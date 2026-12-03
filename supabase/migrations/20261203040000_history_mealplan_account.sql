-- Recipe history, meal plan, and account deletion.

-- ============================================================================
-- Recipe history: every edit to a recipe's content saves the previous version.
-- ============================================================================

create table recipes.recipe_versions (
  id          uuid primary key default gen_random_uuid(),
  recipe_id   uuid not null references recipes.recipes (id) on delete cascade,
  saved_by    uuid references auth.users (id),
  title       text not null,
  description text,
  source_name text,
  servings    int,
  prep_min    int,
  cook_min    int,
  ingredients jsonb not null,
  steps       jsonb not null,
  tags        text[] not null,
  edited_at   timestamptz not null,   -- when this version was current until
  created_at  timestamptz not null default now()
);
create index on recipes.recipe_versions (recipe_id, created_at desc);

create function recipes.save_recipe_version()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (old.title, old.description, old.source_name, old.servings, old.prep_min, old.cook_min,
      old.ingredients, old.steps, old.tags)
     is distinct from
     (new.title, new.description, new.source_name, new.servings, new.prep_min, new.cook_min,
      new.ingredients, new.steps, new.tags) then
    insert into recipes.recipe_versions
      (recipe_id, saved_by, title, description, source_name, servings, prep_min, cook_min,
       ingredients, steps, tags, edited_at)
    values
      (old.id, auth.uid(), old.title, old.description, old.source_name, old.servings, old.prep_min,
       old.cook_min, old.ingredients, old.steps, old.tags, now());
    -- Keep the 50 most recent versions per recipe.
    delete from recipes.recipe_versions
    where recipe_id = old.id
      and id not in (
        select id from recipes.recipe_versions where recipe_id = old.id order by created_at desc limit 50
      );
  end if;
  return new;
end;
$$;
create trigger save_recipe_version before update on recipes.recipes
  for each row execute function recipes.save_recipe_version();

alter table recipes.recipe_versions enable row level security;
-- Only the recipe's owner sees its history (old versions may hold things they removed on purpose).
create policy "versions: recipe owner reads" on recipes.recipe_versions
  for select to authenticated
  using (exists (select 1 from recipes.recipes r
                 where r.id = recipe_versions.recipe_id and r.owner_id = (select auth.uid())));

-- ============================================================================
-- Meal plan: your own list of what you're cooking when.
-- ============================================================================

create table recipes.meal_plan (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id),
  day        date not null,
  meal       text not null default 'dinner' check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id  uuid references recipes.recipes (id) on delete cascade,
  note       text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  check (recipe_id is not null or note is not null)
);
create index on recipes.meal_plan (user_id, day);

alter table recipes.meal_plan enable row level security;
create policy "meal plan: own rows" on recipes.meal_plan
  for select to authenticated using (user_id = (select auth.uid()));
create policy "meal plan: add recipes you can see" on recipes.meal_plan
  for insert to authenticated
  with check (user_id = (select auth.uid()) and (recipe_id is null or recipes.can_view_recipe(recipe_id)));
create policy "meal plan: edit own" on recipes.meal_plan
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and (recipe_id is null or recipes.can_view_recipe(recipe_id)));
create policy "meal plan: delete own" on recipes.meal_plan
  for delete to authenticated using (user_id = (select auth.uid()));

-- ============================================================================
-- Account deletion
-- Recipes the person shared into cookbooks with other people stay (shown as by
-- "Former member") so families don't lose them; everything else of theirs goes.
-- The app deletes photo files first (storage can't be cleaned from SQL), using
-- account_deletion_plan() to know which recipes go.
-- ============================================================================

create function recipes.account_deletion_plan()
returns table (recipe_id uuid, title text, keep boolean)
language sql stable security definer set search_path = '' as $$
  select r.id, r.title,
    exists (
      select 1
      from recipes.cookbook_recipes cr
      join recipes.cookbook_members m on m.cookbook_id = cr.cookbook_id
      where cr.recipe_id = r.id
        and cr.added_by = r.owner_id
        and m.user_id <> r.owner_id
    )
  from recipes.recipes r
  where r.owner_id = auth.uid()
  order by r.title;
$$;

create function recipes.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare
  me       uuid := auth.uid();
  cb       uuid;
  heir     uuid;
  drop_ids uuid[];
begin
  if me is null then
    raise exception 'Not signed in';
  end if;

  -- Recipes that go (decided before memberships change).
  drop_ids := array(select p.recipe_id from recipes.account_deletion_plan() p where not p.keep);

  -- Owned cookbooks: hand over to the longest-standing co-owner, else member; else delete.
  for cb in select id from recipes.cookbooks where owner_id = me loop
    select m.user_id into heir
    from recipes.cookbook_members m
    where m.cookbook_id = cb and m.user_id <> me
    order by (m.role = 'co_owner') desc, m.created_at asc
    limit 1;

    if heir is null then
      delete from recipes.cookbooks where id = cb;
    else
      delete from recipes.cookbook_members where cookbook_id = cb and user_id = me;
      update recipes.cookbook_members set role = 'owner' where cookbook_id = cb and user_id = heir;
      update recipes.cookbooks set owner_id = heir where id = cb;
    end if;
  end loop;

  delete from recipes.cookbook_members where user_id = me;
  delete from recipes.recipes where id = any(drop_ids);
  delete from recipes.recipe_photos where uploaded_by = me and kind = 'made_this';
  delete from recipes.likes where user_id = me;
  delete from recipes.saves where user_id = me;
  delete from recipes.meal_plan where user_id = me;

  update recipes.profiles
  set deleted_at = now(), display_name = '', avatar_url = null, bio = null, is_public = false
  where user_id = me;
end;
$$;

-- ============================================================================
-- Grants
-- ============================================================================

grant select on recipes.recipe_versions to authenticated;
grant select, insert, update, delete on recipes.meal_plan to authenticated;

revoke execute on function recipes.save_recipe_version() from public;
revoke execute on function recipes.account_deletion_plan() from public;
revoke execute on function recipes.delete_my_account() from public;
grant execute on function recipes.account_deletion_plan() to authenticated;
grant execute on function recipes.delete_my_account() to authenticated;
