-- Moderation: reports, admin tools, a 24-hour wait before new accounts post
-- publicly, and keeping photos imported from other websites out of public view.

-- ============================================================================
-- Admins (add yourself once, see the bottom of this file)
-- ============================================================================

create table recipes.admins (
  user_id    uuid primary key references auth.users (id),
  created_at timestamptz not null default now()
);
alter table recipes.admins enable row level security;
-- No policies: only security-definer functions read it.

create function recipes.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from recipes.admins where user_id = auth.uid());
$$;

-- ============================================================================
-- Reports
-- ============================================================================

create table recipes.reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references auth.users (id),
  target_type text not null check (target_type in ('recipe', 'cookbook', 'comment', 'photo')),
  target_id   uuid not null,
  reason      text not null check (reason in ('spam', 'offensive', 'copyright', 'other')),
  details     text check (char_length(details) <= 1000),
  status      text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolved_by uuid references auth.users (id),
  resolved_at timestamptz,
  created_at  timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)   -- one report per person per thing
);
create index on recipes.reports (status, created_at desc);

alter table recipes.reports enable row level security;
create policy "reports: anyone signed in can report" on recipes.reports
  for insert to authenticated with check (reporter_id = (select auth.uid()) and status = 'open');
create policy "reports: admins read" on recipes.reports
  for select to authenticated using (recipes.is_admin());
create policy "reports: admins update" on recipes.reports
  for update to authenticated using (recipes.is_admin()) with check (recipes.is_admin());

-- The admin queue: each open report with a short description of what it points at,
-- readable even after the thing itself was made private.
create function recipes.admin_report_list(p_status text default 'open')
returns table (
  id uuid, target_type text, target_id uuid, reason text, details text, status text, created_at timestamptz,
  reporter text, target_label text, target_owner text, target_owner_id uuid, recipe_id uuid,
  storage_path text, thumb_path text, still_public boolean, report_count bigint
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not recipes.is_admin() then
    raise exception 'Admins only';
  end if;
  return query
  select r.id, r.target_type, r.target_id, r.reason, r.details, r.status, r.created_at,
    coalesce(nullif(rp.display_name, ''), 'Someone'),
    coalesce(rec.title, cb.name, left(cm.body, 140), ph_rec.title, '(deleted)'),
    coalesce(nullif(op.display_name, ''), 'Someone'),
    coalesce(rec.owner_id, cb.owner_id, cm.author_id, ph.uploaded_by),
    coalesce(rec.id, cm.recipe_id, ph.recipe_id),
    ph.storage_path, ph.thumb_path,
    coalesce(rec.visibility = 'public', cb.is_public, cm.id is not null, ph.id is not null, false),
    count(*) over (partition by r.target_type, r.target_id)
  from recipes.reports r
  left join recipes.profiles rp on rp.user_id = r.reporter_id
  left join recipes.recipes rec on r.target_type = 'recipe' and rec.id = r.target_id
  left join recipes.cookbooks cb on r.target_type = 'cookbook' and cb.id = r.target_id
  left join recipes.comments cm on r.target_type = 'comment' and cm.id = r.target_id
  left join recipes.recipe_photos ph on r.target_type = 'photo' and ph.id = r.target_id
  left join recipes.recipes ph_rec on ph_rec.id = ph.recipe_id
  left join recipes.profiles op on op.user_id = coalesce(rec.owner_id, cb.owner_id, cm.author_id, ph.uploaded_by)
  where r.status = p_status
  order by r.created_at desc;
end;
$$;

-- Admin actions. Each also closes the open reports about that thing.
create function recipes.admin_unpublish(p_type text, p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not recipes.is_admin() then
    raise exception 'Admins only';
  end if;
  if p_type = 'recipe' then
    update recipes.recipes set visibility = 'private' where id = p_id;
  elsif p_type = 'cookbook' then
    update recipes.cookbooks set is_public = false where id = p_id;
  else
    raise exception 'Only recipes and cookbooks can be unpublished';
  end if;
  update recipes.reports set status = 'resolved', resolved_by = auth.uid(), resolved_at = now()
  where target_type = p_type and target_id = p_id and status = 'open';
end;
$$;

-- Deletes a comment or photo row. For photos, returns the storage paths so the
-- app can delete the files (allowed for admins by the storage policy below).
create function recipes.admin_remove(p_type text, p_id uuid)
returns text[] language plpgsql security definer set search_path = '' as $$
declare
  paths text[] := '{}';
begin
  if not recipes.is_admin() then
    raise exception 'Admins only';
  end if;
  if p_type = 'comment' then
    delete from recipes.comments where id = p_id;
  elsif p_type = 'photo' then
    delete from recipes.recipe_photos where id = p_id
    returning array_remove(array[storage_path, thumb_path], null) into paths;
  else
    raise exception 'Only comments and photos can be removed';
  end if;
  update recipes.reports set status = 'resolved', resolved_by = auth.uid(), resolved_at = now()
  where target_type = p_type and target_id = p_id and status = 'open';
  return coalesce(paths, '{}');
end;
$$;

create policy "recipe-photos: admins delete" on storage.objects
  for delete to authenticated using (bucket_id = 'recipe-photos' and recipes.is_admin());

-- ============================================================================
-- New accounts wait 24 hours before posting anything public
-- (public recipes, public cookbooks, comments others can read publicly).
-- ============================================================================

create function recipes.account_old_enough()
returns boolean language sql stable security definer set search_path = '' as $$
  select recipes.is_admin()
      or coalesce((select created_at from auth.users where id = auth.uid()) < now() - interval '24 hours', false);
$$;

create function recipes.guard_new_account_public()
returns trigger language plpgsql set search_path = '' as $$
declare
  going_public boolean;
begin
  if tg_table_name = 'recipes' then
    going_public := new.visibility = 'public' and (tg_op = 'INSERT' or old.visibility <> 'public');
  elsif tg_table_name = 'cookbooks' then
    going_public := new.is_public and (tg_op = 'INSERT' or not old.is_public);
  else -- comments: public thread, or a public cookbook's thread
    going_public := new.cookbook_id is null
      or exists (select 1 from recipes.cookbooks c where c.id = new.cookbook_id and c.is_public);
  end if;
  -- Only the person acting is checked; system work (auth.uid() null) passes.
  if going_public and auth.uid() is not null and not recipes.account_old_enough() then
    raise exception 'New accounts can share publicly after their first 24 hours.';
  end if;
  return new;
end;
$$;

create trigger guard_new_account_public before insert or update of visibility on recipes.recipes
  for each row execute function recipes.guard_new_account_public();
create trigger guard_new_account_public before insert or update of is_public on recipes.cookbooks
  for each row execute function recipes.guard_new_account_public();
create trigger guard_new_account_public before insert on recipes.comments
  for each row execute function recipes.guard_new_account_public();

-- ============================================================================
-- Imported recipes: photos brought in from another website stay private.
-- ============================================================================

alter table recipes.recipes add column imported_from text;           -- source web address, if imported
alter table recipes.recipe_photos add column imported boolean not null default false;

create function recipes.guard_imported_photos()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_table_name = 'recipes' then
    if new.visibility = 'public' and exists (
      select 1 from recipes.recipe_photos p where p.recipe_id = new.id and p.imported
    ) then
      raise exception 'Remove the photos imported from another website before making this recipe public. They belong to that site.';
    end if;
  elsif new.imported and exists (
    select 1 from recipes.recipes r where r.id = new.recipe_id and r.visibility = 'public'
  ) then
    raise exception 'Photos imported from another website can''t be added to a public recipe.';
  end if;
  return new;
end;
$$;

create trigger guard_imported_photos before insert or update of visibility on recipes.recipes
  for each row execute function recipes.guard_imported_photos();
create trigger guard_imported_photos before insert or update of imported on recipes.recipe_photos
  for each row execute function recipes.guard_imported_photos();

-- Copies keep the "imported" flag on the photos they carry over (the app copies
-- photo rows itself; fork_recipe copies the text and imported_from).
create or replace function recipes.fork_recipe(p_recipe_id uuid)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  src    recipes.recipes;
  new_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to fork recipes';
  end if;
  if not recipes.can_view_recipe(p_recipe_id) then
    raise exception 'Recipe not found';
  end if;
  select * into src from recipes.recipes where id = p_recipe_id;
  insert into recipes.recipes (
    owner_id, title, description, source_name, servings, prep_min, cook_min,
    ingredients, steps, tags, visibility, forked_from_id, original_author_id, from_private, imported_from
  ) values (
    auth.uid(), src.title, src.description, src.source_name, src.servings, src.prep_min, src.cook_min,
    src.ingredients, src.steps, src.tags, 'private',
    src.id, src.owner_id, src.from_private or src.visibility = 'private', src.imported_from
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- ============================================================================
-- Grants
-- ============================================================================

grant select, insert, update on recipes.reports to authenticated;
revoke execute on function recipes.is_admin() from public;
revoke execute on function recipes.admin_report_list(text) from public;
revoke execute on function recipes.admin_unpublish(text, uuid) from public;
revoke execute on function recipes.admin_remove(text, uuid) from public;
revoke execute on function recipes.account_old_enough() from public;
revoke execute on function recipes.guard_new_account_public() from public;
revoke execute on function recipes.guard_imported_photos() from public;
grant execute on function recipes.is_admin() to anon, authenticated;
grant execute on function recipes.account_old_enough() to authenticated;
grant execute on function recipes.admin_report_list(text) to authenticated;
grant execute on function recipes.admin_unpublish(text, uuid) to authenticated;
grant execute on function recipes.admin_remove(text, uuid) to authenticated;

-- ============================================================================
-- Make yourself an admin (run once, with your sign-in email):
--   insert into recipes.admins (user_id)
--   select id from auth.users where email = 'you@example.com';
-- ============================================================================
