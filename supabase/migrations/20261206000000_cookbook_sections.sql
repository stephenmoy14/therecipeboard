-- Sections inside a cookbook (Thanksgiving, Appetizers…): one level, shared
-- with the whole cookbook. A recipe sits in at most one section per cookbook.

create table recipes.cookbook_sections (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references recipes.cookbooks (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 80),
  position    int not null default 0,
  created_at  timestamptz not null default now()
);
create index on recipes.cookbook_sections (cookbook_id, position);

-- Deleting a section moves its recipes to "Other" (no section), never deletes them.
alter table recipes.cookbook_recipes
  add column section_id uuid references recipes.cookbook_sections (id) on delete set null;

alter table recipes.cookbook_sections enable row level security;

-- Visible to anyone who can see the cookbook (cookbooks' own rules decide).
create policy "sections: visible with the cookbook" on recipes.cookbook_sections
  for select to anon, authenticated
  using (exists (select 1 from recipes.cookbooks c where c.id = cookbook_sections.cookbook_id));
create policy "sections: owner and co-owners add" on recipes.cookbook_sections
  for insert to authenticated with check (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));
create policy "sections: owner and co-owners edit" on recipes.cookbook_sections
  for update to authenticated
  using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'))
  with check (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));
create policy "sections: owner and co-owners delete" on recipes.cookbook_sections
  for delete to authenticated using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));

-- Moving recipes between sections: owner/co-owner any; contributors the ones they added.
drop policy "cookbook recipes: owner and co-owners reorder" on recipes.cookbook_recipes;
create policy "cookbook recipes: move and reorder" on recipes.cookbook_recipes
  for update to authenticated
  using (
    recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
    or (recipes.cookbook_role(cookbook_id) = 'contributor' and added_by = (select auth.uid()))
  )
  with check (
    recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
    or (recipes.cookbook_role(cookbook_id) = 'contributor' and added_by = (select auth.uid()))
  );

-- A link may only change its section and position. Locking recipe_id keeps the
-- leak rule from being bypassed by editing a link to point at a private recipe.
-- The section must belong to the same cookbook.
create function recipes.guard_cookbook_link()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.cookbook_id <> old.cookbook_id or new.added_by <> old.added_by
       or (new.recipe_id is distinct from old.recipe_id and new.recipe_id is not null) then
      raise exception 'Only the section and order of a cookbook recipe can be changed';
    end if;
  end if;
  if new.section_id is not null and not exists (
    select 1 from recipes.cookbook_sections s where s.id = new.section_id and s.cookbook_id = new.cookbook_id
  ) then
    raise exception 'That section belongs to a different cookbook';
  end if;
  return new;
end;
$$;
create trigger guard_cookbook_link before insert or update on recipes.cookbook_recipes
  for each row execute function recipes.guard_cookbook_link();

grant select on recipes.cookbook_sections to anon, authenticated;
grant insert, update, delete on recipes.cookbook_sections to authenticated;
revoke execute on function recipes.guard_cookbook_link() from public;
