-- Explore search ignores accents: "creme brulee" finds "Crème Brûlée".
create extension if not exists unaccent with schema extensions;

create or replace function recipes.search_public_recipes(
  p_query  text   default '',
  p_tags   text[] default '{}',
  p_sort   text   default 'new',
  p_limit  int    default 48,
  p_offset int    default 0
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
