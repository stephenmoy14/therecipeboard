-- Diet labels (a fixed list, so they stay consistent and filterable) and a
-- personal grocery list.

-- ============================================================================
-- Diet labels
-- ============================================================================

alter table recipes.recipes add column diet text[] not null default '{}';
alter table recipes.recipes add constraint diet_known_labels check (
  diet <@ array['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'egg_free']::text[]
);

-- Explore search gains a diet filter. The old signature is replaced.
drop function recipes.search_public_recipes(text, text[], text, int, int);

create function recipes.search_public_recipes(
  p_query  text   default '',
  p_tags   text[] default '{}',
  p_sort   text   default 'new',
  p_limit  int    default 48,
  p_offset int    default 0,
  p_diet   text[] default '{}'
)
returns setof recipes.recipes
language sql stable set search_path = '' as $$
  with words as (
    select w
    from unnest(string_to_array(extensions.unaccent(lower(trim(coalesce(p_query, '')))), ' ')) as w
    where w <> ''
  )
  select r.*
  from recipes.recipes r
  left join recipes.recipe_stats s on s.recipe_id = r.id
  where r.visibility = 'public'
    and r.tags @> coalesce(p_tags, '{}')
    and r.diet @> coalesce(p_diet, '{}')
    and not exists (
      select 1 from words
      where position(words.w in extensions.unaccent(lower(
        r.title || ' ' || coalesce(r.description, '') || ' ' || coalesce(r.source_name, '') || ' ' ||
        array_to_string(r.tags, ' ') || ' ' || r.ingredients::text
      ))) = 0
    )
  order by
    (select count(*) from words where position(words.w in extensions.unaccent(lower(r.title))) > 0) desc,
    case when p_sort = 'liked' then coalesce(s.like_count, 0) end desc nulls last,
    r.created_at desc
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;

revoke execute on function recipes.search_public_recipes(text, text[], text, int, int, text[]) from public;
grant execute on function recipes.search_public_recipes(text, text[], text, int, int, text[]) to anon, authenticated;

-- Copies keep the diet labels.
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
    ingredients, steps, tags, diet, visibility, forked_from_id, original_author_id, from_private, imported_from
  ) values (
    auth.uid(), src.title, src.description, src.source_name, src.servings, src.prep_min, src.cook_min,
    src.ingredients, src.steps, src.tags, src.diet, 'private',
    src.id, src.owner_id, src.from_private or src.visibility = 'private', src.imported_from
  )
  returning id into new_id;
  return new_id;
end;
$$;

-- ============================================================================
-- Grocery list: your own, private.
-- ============================================================================

create table recipes.grocery_items (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users (id),
  text       text not null check (char_length(text) between 1 and 200),
  aisle      text not null default 'other',
  checked    boolean not null default false,
  recipe_id  uuid references recipes.recipes (id) on delete set null, -- which recipe it came from
  created_at timestamptz not null default now()
);
create index on recipes.grocery_items (user_id, checked, created_at);

alter table recipes.grocery_items enable row level security;
create policy "groceries: own rows" on recipes.grocery_items
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on recipes.grocery_items to authenticated;

-- Account deletion also clears the grocery list (same function, one line added).
create or replace function recipes.delete_my_account()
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

  drop_ids := array(select p.recipe_id from recipes.account_deletion_plan() p where not p.keep);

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
  delete from recipes.grocery_items where user_id = me;

  update recipes.profiles
  set deleted_at = now(), display_name = '', avatar_url = null, bio = null, is_public = false
  where user_id = me;
end;
$$;
