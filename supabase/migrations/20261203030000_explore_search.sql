-- Explore search in the database, popular tags, and a member count that
-- visitors to a public cookbook may see.

-- Public recipes matching every word of the query (title, story, "from", tags,
-- ingredients) and all the given tags. Title matches first, then by sort.
-- Runs as the caller, so RLS still applies.
create function recipes.search_public_recipes(
  p_query  text   default '',
  p_tags   text[] default '{}',
  p_sort   text   default 'new',   -- 'new' | 'liked'
  p_limit  int    default 48,
  p_offset int    default 0
)
returns setof recipes.recipes
language sql stable set search_path = '' as $$
  with words as (
    select w from unnest(string_to_array(lower(trim(coalesce(p_query, ''))), ' ')) as w where w <> ''
  )
  select r.*
  from recipes.recipes r
  left join recipes.recipe_stats s on s.recipe_id = r.id
  where r.visibility = 'public'
    and r.tags @> coalesce(p_tags, '{}')
    and not exists (
      select 1 from words
      where position(words.w in lower(
        r.title || ' ' || coalesce(r.description, '') || ' ' || coalesce(r.source_name, '') || ' ' ||
        array_to_string(r.tags, ' ') || ' ' || r.ingredients::text
      )) = 0
    )
  order by
    (select count(*) from words where position(words.w in lower(r.title)) > 0) desc,
    case when p_sort = 'liked' then coalesce(s.like_count, 0) end desc nulls last,
    r.created_at desc
  limit least(greatest(p_limit, 1), 100)
  offset greatest(p_offset, 0);
$$;

-- Most-used tags across public recipes.
create function recipes.public_tag_counts(p_limit int default 20)
returns table (tag text, recipe_count bigint)
language sql stable set search_path = '' as $$
  select t, count(*)
  from recipes.recipes r, unnest(r.tags) as t
  where r.visibility = 'public'
  group by t
  order by count(*) desc, t
  limit least(greatest(p_limit, 1), 100);
$$;

-- Member count for a cookbook you can see (members, or anyone if it's public).
-- Visitors see how many people are in it, never who.
create function recipes.cookbook_member_count(p_cookbook_id uuid)
returns int
language sql stable security definer set search_path = '' as $$
  select count(*)::int
  from recipes.cookbook_members m
  join recipes.cookbooks c on c.id = m.cookbook_id
  where m.cookbook_id = p_cookbook_id
    and (c.is_public or recipes.cookbook_role(c.id) is not null);
$$;

revoke execute on function recipes.search_public_recipes(text, text[], text, int, int) from public;
revoke execute on function recipes.public_tag_counts(int) from public;
revoke execute on function recipes.cookbook_member_count(uuid) from public;
grant execute on function recipes.search_public_recipes(text, text[], text, int, int) to anon, authenticated;
grant execute on function recipes.public_tag_counts(int) to anon, authenticated;
grant execute on function recipes.cookbook_member_count(uuid) to anon, authenticated;
