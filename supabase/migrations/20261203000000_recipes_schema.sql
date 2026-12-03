-- The Recipe Board — initial schema
-- Lives in its own `recipes` schema inside the poker tracker's Supabase project.
-- After running: Dashboard → Project Settings → API → add `recipes` to "Exposed schemas".

create schema if not exists recipes;

-- ============================================================================
-- Tables
-- ============================================================================

create table recipes.profiles (
  user_id      uuid primary key references auth.users (id),
  display_name text not null default '' check (char_length(display_name) <= 60),
  avatar_url   text,
  bio          text check (char_length(bio) <= 500),
  is_public    boolean not null default false,
  deleted_at   timestamptz,              -- set on account deletion; row is kept ("Former member")
  created_at   timestamptz not null default now()
);

create table recipes.recipes (
  id                 uuid primary key default gen_random_uuid(),
  owner_id           uuid not null references auth.users (id),
  title              text not null check (char_length(title) between 1 and 200),
  description        text,
  source_name        text,                -- "from", e.g. Grandma
  servings           int check (servings > 0),
  prep_min           int check (prep_min >= 0),
  cook_min           int check (cook_min >= 0),
  ingredients        jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array'),
  steps              jsonb not null default '[]' check (jsonb_typeof(steps) = 'array'),
  tags               text[] not null default '{}',
  visibility         text not null default 'private' check (visibility in ('private', 'public')),
  forked_from_id     uuid references recipes.recipes (id) on delete set null,
  original_author_id uuid references auth.users (id),
  from_private       boolean not null default false,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint private_forks_stay_private check (not (from_private and visibility = 'public'))
);

create table recipes.recipe_photos (
  id           uuid primary key default gen_random_uuid(),
  recipe_id    uuid not null references recipes.recipes (id) on delete cascade,
  storage_path text not null,
  thumb_path   text,
  position     int not null default 0,
  uploaded_by  uuid not null default auth.uid() references auth.users (id),
  kind         text not null default 'owner' check (kind in ('owner', 'made_this')),
  created_at   timestamptz not null default now()
);

create table recipes.cookbooks (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users (id),
  name        text not null check (char_length(name) between 1 and 120),
  description text,
  cover_path  text,
  is_public   boolean not null default false,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table recipes.cookbook_members (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references recipes.cookbooks (id) on delete cascade,
  user_id     uuid not null references auth.users (id),
  role        text not null check (role in ('owner', 'co_owner', 'contributor', 'viewer')),
  created_at  timestamptz not null default now(),
  unique (cookbook_id, user_id)
);
create unique index one_owner_per_cookbook on recipes.cookbook_members (cookbook_id) where role = 'owner';

create table recipes.cookbook_recipes (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references recipes.cookbooks (id) on delete cascade,
  recipe_id   uuid references recipes.recipes (id) on delete set null,  -- null = "no longer available"
  added_by    uuid not null default auth.uid() references auth.users (id),
  position    int not null default 0,
  created_at  timestamptz not null default now(),
  unique (cookbook_id, recipe_id)
);

create table recipes.invites (
  id          uuid primary key default gen_random_uuid(),
  cookbook_id uuid not null references recipes.cookbooks (id) on delete cascade,
  code        text not null unique
              default translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_'),
  role        text not null check (role in ('co_owner', 'contributor', 'viewer')),
  created_by  uuid not null default auth.uid() references auth.users (id),
  expires_at  timestamptz,
  max_uses    int check (max_uses > 0),
  uses        int not null default 0,
  created_at  timestamptz not null default now()
);

create table recipes.comments (
  id          uuid primary key default gen_random_uuid(),
  recipe_id   uuid not null references recipes.recipes (id) on delete cascade,
  cookbook_id uuid references recipes.cookbooks (id) on delete cascade,  -- null = public thread
  author_id   uuid not null default auth.uid() references auth.users (id),
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table recipes.likes (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references recipes.recipes (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  unique (recipe_id, user_id)
);

create table recipes.saves (
  id         uuid primary key default gen_random_uuid(),
  recipe_id  uuid not null references recipes.recipes (id) on delete cascade,
  user_id    uuid not null default auth.uid() references auth.users (id),
  created_at timestamptz not null default now(),
  unique (recipe_id, user_id)
);

-- Indexes for foreign keys and the lookups the policies make
create index on recipes.recipes (owner_id);
create index on recipes.recipes (visibility) where visibility = 'public';
create index on recipes.recipes (forked_from_id);
create index on recipes.recipe_photos (recipe_id);
create index on recipes.cookbook_members (user_id);
create index on recipes.cookbook_recipes (recipe_id);
create index on recipes.comments (recipe_id, cookbook_id);
create index on recipes.likes (user_id);
create index on recipes.saves (user_id);

-- ============================================================================
-- Helper functions
-- security definer: they read tables without RLS, so policies that check each
-- other (cookbooks ↔ members ↔ recipes) don't recurse forever.
-- ============================================================================

create function recipes.cookbook_role(p_cookbook_id uuid)
returns text language sql stable security definer set search_path = '' as $$
  select role from recipes.cookbook_members
  where cookbook_id = p_cookbook_id and user_id = auth.uid();
$$;

-- True when the caller owns the recipe, it is public, or its OWNER added it to a
-- cookbook the caller belongs to. Links added by anyone else never grant access.
create function recipes.can_view_recipe(p_recipe_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from recipes.recipes r
    where r.id = p_recipe_id
      and (
        r.owner_id = auth.uid()
        or r.visibility = 'public'
        or exists (
          select 1
          from recipes.cookbook_recipes cr
          join recipes.cookbook_members m on m.cookbook_id = cr.cookbook_id
          where cr.recipe_id = r.id
            and cr.added_by = r.owner_id
            and m.user_id = auth.uid()
        )
      )
  );
$$;

create function recipes.shares_cookbook_with(p_user_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from recipes.cookbook_members me
    join recipes.cookbook_members them on them.cookbook_id = me.cookbook_id
    where me.user_id = auth.uid() and them.user_id = p_user_id
  );
$$;

create function recipes.cookbook_has_private_recipes(p_cookbook_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from recipes.cookbook_recipes cr
    join recipes.recipes r on r.id = cr.recipe_id
    where cr.cookbook_id = p_cookbook_id and r.visibility = 'private'
  );
$$;

-- First folder of a storage path as a uuid, or null if it isn't one.
create function recipes.path_recipe_id(p_name text)
returns uuid language plpgsql stable set search_path = '' as $$
begin
  return (storage.foldername(p_name))[1]::uuid;
exception when others then
  return null;
end;
$$;

-- ============================================================================
-- Triggers
-- ============================================================================

-- recipes: ownership and fork credit can't be edited; keep updated_at fresh.
create function recipes.guard_recipe_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.owner_id <> old.owner_id
     or new.original_author_id is distinct from old.original_author_id
     or new.from_private <> old.from_private then
    raise exception 'owner_id, original_author_id and from_private cannot be changed';
  end if;
  -- forked_from_id may only go to null (ON DELETE SET NULL when the original is deleted)
  if new.forked_from_id is distinct from old.forked_from_id and new.forked_from_id is not null then
    raise exception 'forked_from_id cannot be changed';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger guard_recipe_update before update on recipes.recipes
  for each row execute function recipes.guard_recipe_update();

-- recipes: going private removes the recipe from every public cookbook.
create function recipes.on_recipe_private()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from recipes.cookbook_recipes cr
  using recipes.cookbooks c
  where c.id = cr.cookbook_id and c.is_public and cr.recipe_id = new.id;
  return new;
end;
$$;
create trigger on_recipe_private after update of visibility on recipes.recipes
  for each row when (old.visibility = 'public' and new.visibility = 'private')
  execute function recipes.on_recipe_private();

-- cookbooks: the creator becomes the owner member.
create function recipes.add_cookbook_owner()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into recipes.cookbook_members (cookbook_id, user_id, role)
  values (new.id, new.owner_id, 'owner');
  return new;
end;
$$;
create trigger add_cookbook_owner after insert on recipes.cookbooks
  for each row execute function recipes.add_cookbook_owner();

-- cookbooks: owner only changes through transfer_ownership(); can't go public
-- while it holds private recipes; keep updated_at fresh.
create function recipes.guard_cookbook_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.owner_id <> old.owner_id
     and current_user not in ('postgres', 'supabase_admin', 'service_role') then
    raise exception 'Use recipes.transfer_ownership() to change the owner';
  end if;
  if new.is_public and not old.is_public and recipes.cookbook_has_private_recipes(new.id) then
    raise exception 'Publish or remove the private recipes in this cookbook first';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger guard_cookbook_update before update on recipes.cookbooks
  for each row execute function recipes.guard_cookbook_update();

create function recipes.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger touch_comment before update on recipes.comments
  for each row execute function recipes.touch_updated_at();

-- ============================================================================
-- Server functions called from the app (supabase.schema('recipes').rpc(...))
-- ============================================================================

-- Copy a recipe the caller can see into a new private recipe they own.
-- Photos are not copied here; the app copies the files and inserts photo rows.
create function recipes.fork_recipe(p_recipe_id uuid)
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
    ingredients, steps, tags, visibility,
    forked_from_id, original_author_id, from_private
  ) values (
    auth.uid(), src.title, src.description, src.source_name, src.servings, src.prep_min, src.cook_min,
    src.ingredients, src.steps, src.tags, 'private',
    src.id, src.owner_id, src.from_private or src.visibility = 'private'
  )
  returning id into new_id;

  return new_id;
end;
$$;

-- Join a cookbook with an invite code. Returns the cookbook id.
create function recipes.redeem_invite(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  inv recipes.invites;
begin
  if auth.uid() is null then
    raise exception 'Sign in to join a cookbook';
  end if;

  select * into inv from recipes.invites where code = p_code for update;
  if not found then
    raise exception 'Invite not found';
  end if;
  if inv.expires_at is not null and inv.expires_at < now() then
    raise exception 'This invite has expired';
  end if;
  if inv.max_uses is not null and inv.uses >= inv.max_uses then
    raise exception 'This invite has been used up';
  end if;

  insert into recipes.cookbook_members (cookbook_id, user_id, role)
  values (inv.cookbook_id, auth.uid(), inv.role)
  on conflict (cookbook_id, user_id) do nothing;   -- already a member: keep current role

  if found then
    update recipes.invites set uses = uses + 1 where id = inv.id;
  end if;

  return inv.cookbook_id;
end;
$$;

-- Hand ownership to another member; the old owner becomes a co-owner.
create function recipes.transfer_ownership(p_cookbook_id uuid, p_new_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if recipes.cookbook_role(p_cookbook_id) is distinct from 'owner' then
    raise exception 'Only the owner can transfer ownership';
  end if;
  if p_new_owner = auth.uid() then
    return;
  end if;
  if not exists (
    select 1 from recipes.cookbook_members
    where cookbook_id = p_cookbook_id and user_id = p_new_owner
  ) then
    raise exception 'The new owner must already be a member';
  end if;

  update recipes.cookbook_members set role = 'co_owner'
  where cookbook_id = p_cookbook_id and user_id = auth.uid();
  update recipes.cookbook_members set role = 'owner'
  where cookbook_id = p_cookbook_id and user_id = p_new_owner;
  update recipes.cookbooks set owner_id = p_new_owner where id = p_cookbook_id;
end;
$$;

-- ============================================================================
-- Views (run as their owner, so they can show limited data past RLS on purpose)
-- ============================================================================

-- How to show a person anywhere in the app. Respects profile visibility.
create view recipes.profile_cards as
select
  p.user_id,
  case
    when p.deleted_at is not null then 'Former member'
    when p.is_public or p.user_id = auth.uid() or recipes.shares_cookbook_with(p.user_id)
      then p.display_name
    else 'A home cook'
  end as display_name,
  case
    when p.deleted_at is null
     and (p.is_public or p.user_id = auth.uid() or recipes.shares_cookbook_with(p.user_id))
      then p.avatar_url
  end as avatar_url,
  case when p.deleted_at is null and p.is_public then p.bio end as bio,
  (p.is_public and p.deleted_at is null) as has_profile_page
from recipes.profiles p;

-- Like and save counts for public recipes.
create view recipes.recipe_stats as
select
  r.id as recipe_id,
  (select count(*) from recipes.likes l where l.recipe_id = r.id) as like_count,
  (select count(*) from recipes.saves s where s.recipe_id = r.id) as save_count
from recipes.recipes r
where r.visibility = 'public';

-- ============================================================================
-- Row level security
-- ============================================================================

alter table recipes.profiles         enable row level security;
alter table recipes.recipes          enable row level security;
alter table recipes.recipe_photos    enable row level security;
alter table recipes.cookbooks        enable row level security;
alter table recipes.cookbook_members enable row level security;
alter table recipes.cookbook_recipes enable row level security;
alter table recipes.invites          enable row level security;
alter table recipes.comments         enable row level security;
alter table recipes.likes            enable row level security;
alter table recipes.saves            enable row level security;

-- profiles: your own row only; everyone else goes through profile_cards.
create policy "profiles: read own" on recipes.profiles
  for select to authenticated using (user_id = (select auth.uid()));
create policy "profiles: insert own" on recipes.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "profiles: update own" on recipes.profiles
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- recipes
create policy "recipes: read if visible" on recipes.recipes
  for select to anon, authenticated
  using (
    owner_id = (select auth.uid())
    or visibility = 'public'
    or recipes.can_view_recipe(id)
  );
create policy "recipes: insert own, forks only via fork_recipe" on recipes.recipes
  for insert to authenticated
  with check (
    owner_id = (select auth.uid())
    and forked_from_id is null
    and original_author_id is null
    and from_private = false
  );
create policy "recipes: owner updates" on recipes.recipes
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "recipes: owner deletes" on recipes.recipes
  for delete to authenticated using (owner_id = (select auth.uid()));

-- recipe_photos
create policy "photos: read if recipe visible" on recipes.recipe_photos
  for select to anon, authenticated using (recipes.can_view_recipe(recipe_id));
create policy "photos: owner photos or 'I made this'" on recipes.recipe_photos
  for insert to authenticated
  with check (
    uploaded_by = (select auth.uid())
    and (
      (kind = 'owner' and exists (
        select 1 from recipes.recipes r
        where r.id = recipe_photos.recipe_id and r.owner_id = (select auth.uid())))
      or (kind = 'made_this' and recipes.can_view_recipe(recipe_id))
    )
  );
create policy "photos: uploader updates" on recipes.recipe_photos
  for update to authenticated
  using (uploaded_by = (select auth.uid())) with check (uploaded_by = (select auth.uid()));
create policy "photos: uploader or recipe owner deletes" on recipes.recipe_photos
  for delete to authenticated
  using (
    uploaded_by = (select auth.uid())
    or exists (
      select 1 from recipes.recipes r
      where r.id = recipe_photos.recipe_id and r.owner_id = (select auth.uid()))
  );

-- cookbooks
create policy "cookbooks: members or public" on recipes.cookbooks
  for select to anon, authenticated
  using (is_public or recipes.cookbook_role(id) is not null);
create policy "cookbooks: create own" on recipes.cookbooks
  for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "cookbooks: owner and co-owners update" on recipes.cookbooks
  for update to authenticated
  using (recipes.cookbook_role(id) in ('owner', 'co_owner'))
  with check (recipes.cookbook_role(id) in ('owner', 'co_owner'));
create policy "cookbooks: owner deletes" on recipes.cookbooks
  for delete to authenticated using (recipes.cookbook_role(id) = 'owner');

-- cookbook_members
create policy "members: visible to members" on recipes.cookbook_members
  for select to authenticated using (recipes.cookbook_role(cookbook_id) is not null);
create policy "members: owner and co-owners add" on recipes.cookbook_members
  for insert to authenticated
  with check (
    recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
    and role <> 'owner'
  );
create policy "members: owner and co-owners change roles below owner" on recipes.cookbook_members
  for update to authenticated
  using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner') and role <> 'owner')
  with check (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner') and role <> 'owner');
create policy "members: remove others, or leave" on recipes.cookbook_members
  for delete to authenticated
  using (
    role <> 'owner'
    and (
      recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
      or user_id = (select auth.uid())
    )
  );

-- cookbook_recipes (the insert rule is the leak rule)
create policy "cookbook recipes: members, or public recipes if public" on recipes.cookbook_recipes
  for select to anon, authenticated
  using (
    recipes.cookbook_role(cookbook_id) is not null
    or (
      exists (select 1 from recipes.cookbooks c
              where c.id = cookbook_recipes.cookbook_id and c.is_public)
      and exists (select 1 from recipes.recipes r
                  where r.id = cookbook_recipes.recipe_id and r.visibility = 'public')
    )
  );
create policy "cookbook recipes: add own or public recipes" on recipes.cookbook_recipes
  for insert to authenticated
  with check (
    added_by = (select auth.uid())
    and recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner', 'contributor')
    and exists (
      select 1 from recipes.recipes r
      where r.id = cookbook_recipes.recipe_id
        and (r.owner_id = (select auth.uid()) or r.visibility = 'public')
        -- public cookbooks only take public recipes
        and (r.visibility = 'public' or not exists (
              select 1 from recipes.cookbooks c
              where c.id = cookbook_recipes.cookbook_id and c.is_public))
    )
  );
create policy "cookbook recipes: owner and co-owners reorder" on recipes.cookbook_recipes
  for update to authenticated
  using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'))
  with check (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));
create policy "cookbook recipes: remove" on recipes.cookbook_recipes
  for delete to authenticated
  using (
    recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
    or (recipes.cookbook_role(cookbook_id) = 'contributor' and added_by = (select auth.uid()))
    or exists (select 1 from recipes.recipes r
               where r.id = cookbook_recipes.recipe_id and r.owner_id = (select auth.uid()))
  );

-- invites
create policy "invites: owner and co-owners read" on recipes.invites
  for select to authenticated using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));
create policy "invites: owner and co-owners create" on recipes.invites
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner')
  );
create policy "invites: owner and co-owners update" on recipes.invites
  for update to authenticated
  using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'))
  with check (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));
create policy "invites: owner and co-owners delete" on recipes.invites
  for delete to authenticated using (recipes.cookbook_role(cookbook_id) in ('owner', 'co_owner'));

-- comments: a cookbook's thread is for its members (public if the cookbook is);
-- cookbook_id null is the recipe's public thread, only on public recipes.
create policy "comments: read thread" on recipes.comments
  for select to anon, authenticated
  using (
    recipes.can_view_recipe(recipe_id)
    and (
      (cookbook_id is null and exists (
        select 1 from recipes.recipes r
        where r.id = comments.recipe_id and r.visibility = 'public'))
      or (cookbook_id is not null and (
        recipes.cookbook_role(cookbook_id) is not null
        or exists (select 1 from recipes.cookbooks c
                   where c.id = comments.cookbook_id and c.is_public)))
    )
  );
create policy "comments: write in a thread you can read" on recipes.comments
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and recipes.can_view_recipe(recipe_id)
    and (
      (cookbook_id is null and exists (
        select 1 from recipes.recipes r
        where r.id = comments.recipe_id and r.visibility = 'public'))
      or (cookbook_id is not null
        and (recipes.cookbook_role(cookbook_id) is not null
             or exists (select 1 from recipes.cookbooks c
                        where c.id = comments.cookbook_id and c.is_public))
        and exists (select 1 from recipes.cookbook_recipes cr
                    where cr.cookbook_id = comments.cookbook_id
                      and cr.recipe_id = comments.recipe_id))
    )
  );
create policy "comments: author edits" on recipes.comments
  for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "comments: author or recipe owner deletes" on recipes.comments
  for delete to authenticated
  using (
    author_id = (select auth.uid())
    or exists (select 1 from recipes.recipes r
               where r.id = comments.recipe_id and r.owner_id = (select auth.uid()))
  );

-- likes and saves: public recipes only; your own rows (counts via recipe_stats)
create policy "likes: read own" on recipes.likes
  for select to authenticated using (user_id = (select auth.uid()));
create policy "likes: like public recipes" on recipes.likes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from recipes.recipes r
                where r.id = likes.recipe_id and r.visibility = 'public')
  );
create policy "likes: unlike" on recipes.likes
  for delete to authenticated using (user_id = (select auth.uid()));

create policy "saves: read own" on recipes.saves
  for select to authenticated using (user_id = (select auth.uid()));
create policy "saves: save public recipes" on recipes.saves
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from recipes.recipes r
                where r.id = saves.recipe_id and r.visibility = 'public')
  );
create policy "saves: unsave" on recipes.saves
  for delete to authenticated using (user_id = (select auth.uid()));

-- ============================================================================
-- Storage: private `recipe-photos` bucket
--   owner photos:      <recipe_id>/<file>.webp
--   "I made this":     <recipe_id>/made/<user_id>/<file>.webp
-- ============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', false, 5242880, array['image/webp', 'image/jpeg'])
on conflict (id) do nothing;

create policy "recipe-photos: read if recipe visible" on storage.objects
  for select to anon, authenticated
  using (
    bucket_id = 'recipe-photos'
    and recipes.can_view_recipe(recipes.path_recipe_id(name))
  );

create policy "recipe-photos: upload" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and (
      -- owner gallery: one folder deep, caller owns the recipe
      (array_length(storage.foldername(name), 1) = 1
       and exists (select 1 from recipes.recipes r
                   where r.id = recipes.path_recipe_id(name)
                     and r.owner_id = (select auth.uid())))
      or
      -- "I made this": <recipe_id>/made/<my id>/..., caller can see the recipe
      ((storage.foldername(name))[2] = 'made'
       and (storage.foldername(name))[3] = (select auth.uid())::text
       and recipes.can_view_recipe(recipes.path_recipe_id(name)))
    )
  );

create policy "recipe-photos: delete" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (
      exists (select 1 from recipes.recipes r
              where r.id = recipes.path_recipe_id(name)
                and r.owner_id = (select auth.uid()))
      or ((storage.foldername(name))[2] = 'made'
          and (storage.foldername(name))[3] = (select auth.uid())::text)
    )
  );

-- ============================================================================
-- Grants (new schemas get nothing by default)
-- ============================================================================

grant usage on schema recipes to anon, authenticated;
grant select on all tables in schema recipes to anon, authenticated;
grant insert, update, delete on all tables in schema recipes to authenticated;

revoke execute on all functions in schema recipes from public, anon, authenticated;
grant execute on function
  recipes.can_view_recipe(uuid),
  recipes.cookbook_role(uuid),
  recipes.shares_cookbook_with(uuid),
  recipes.cookbook_has_private_recipes(uuid),
  recipes.path_recipe_id(text)
  to anon, authenticated;
grant execute on function
  recipes.fork_recipe(uuid),
  recipes.redeem_invite(text),
  recipes.transfer_ownership(uuid, uuid)
  to authenticated;
