import type { Recipe } from './types'

// Client-side search: a family's recipe list is small enough to filter in the browser.

export function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '') // é → e
    .replace(/[^a-z0-9½¼¾⅓⅔\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

type Searchable = Pick<Recipe, 'title' | 'description' | 'source_name' | 'tags' | 'ingredients'>

function haystack(r: Searchable): string {
  return normalize(
    [
      r.title,
      r.description ?? '',
      r.source_name ?? '',
      r.tags.join(' '),
      (r.ingredients ?? []).map((i) => i.item).join(' '),
    ].join(' '),
  )
}

// Every word in the query must appear somewhere (title, story, "from", tags, ingredients).
export function matchesQuery(r: Searchable, query: string): boolean {
  const words = normalize(query).split(' ').filter(Boolean)
  if (!words.length) return true
  const text = haystack(r)
  return words.every((w) => text.includes(w))
}

// Higher = better match; title hits first so "pie" ranks "Apple Pie" above a pie-crust ingredient.
export function score(r: Searchable, query: string): number {
  const words = normalize(query).split(' ').filter(Boolean)
  const title = normalize(r.title)
  const tags = r.tags.map(normalize)
  let s = 0
  for (const w of words) {
    if (title.startsWith(w)) s += 4
    else if (title.includes(w)) s += 3
    if (tags.includes(w)) s += 2
  }
  return s
}

export function hasAllTags(r: Pick<Recipe, 'tags'>, selected: string[]): boolean {
  return selected.every((t) => r.tags.includes(t))
}

export function tagCounts(recipes: Pick<Recipe, 'tags'>[]): [string, number][] {
  const counts = new Map<string, number>()
  for (const r of recipes) for (const t of r.tags) counts.set(t, (counts.get(t) ?? 0) + 1)
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
}

export type SortKey = 'recent' | 'az' | 'quickest'

export function sortRecipes<T extends Pick<Recipe, 'title' | 'updated_at' | 'prep_min' | 'cook_min'>>(
  list: T[],
  key: SortKey,
): T[] {
  const total = (r: T) => {
    const t = (r.prep_min ?? 0) + (r.cook_min ?? 0)
    return t > 0 ? t : Number.POSITIVE_INFINITY // no time set → last
  }
  const copy = [...list]
  if (key === 'az') copy.sort((a, b) => a.title.localeCompare(b.title))
  else if (key === 'quickest') copy.sort((a, b) => total(a) - total(b) || a.title.localeCompare(b.title))
  else copy.sort((a, b) => b.updated_at.localeCompare(a.updated_at))
  return copy
}
