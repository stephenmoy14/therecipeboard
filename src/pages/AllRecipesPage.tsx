import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { NewRecipeButton } from '../components/NewRecipeButton'
import { WhatsNew } from '../components/WhatsNew'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { getProfileCards, listAllRecipes } from '../lib/recipes'
import { hasAllTags, matchesQuery, score, sortRecipes, tagCounts, type SortKey } from '../lib/search'
import { DIETS, hasAllDiets } from '../lib/diet'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

type Show = 'all' | 'mine' | 'shared'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Recently updated' },
  { key: 'az', label: 'A–Z' },
  { key: 'quickest', label: 'Quickest' },
]
const VISIBLE_TAGS = 10

export function AllRecipesPage() {
  const { user } = useAuth()
  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [error, setError] = useState<string | null>(null)
  const [showAllTags, setShowAllTags] = useState(false)

  // Filters live in the URL so Back and refresh keep them.
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const selectedTags = params.getAll('tag')
  const selectedDiets = params.getAll('diet')
  const [tagSearch, setTagSearch] = useState('')
  const sort = (params.get('sort') as SortKey | null) ?? 'recent'
  const show = (params.get('show') as Show | null) ?? 'all'

  function update(change: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params)
    change(next)
    setParams(next, { replace: true })
  }

  useEffect(() => {
    if (!user) return
    listAllRecipes(user.id)
      .then(async (list) => {
        setRecipes(list)
        const others = list.filter((r) => r.owner_id !== user.id).map((r) => r.owner_id)
        if (others.length) setPeople(await getProfileCards(others))
      })
      .catch((e: Error) => setError(e.message))
  }, [user])

  const byOwner = useMemo(() => {
    if (!recipes || !user) return []
    if (show === 'mine') return recipes.filter((r) => r.owner_id === user.id)
    if (show === 'shared') return recipes.filter((r) => r.owner_id !== user.id)
    return recipes
  }, [recipes, show, user])

  const visible = useMemo(() => {
    const filtered = byOwner.filter((r) => hasAllTags(r, selectedTags) && hasAllDiets(r, selectedDiets) && matchesQuery(r, query))
    const sorted = sortRecipes(filtered, sort)
    // While searching, best matches first (stable within equal scores).
    return query.trim() ? [...sorted].sort((a, b) => score(b, query) - score(a, query)) : sorted
    // selectedTags is a fresh array each render; compare by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byOwner, query, sort, selectedTags.join('|'), selectedDiets.join('|')])

  const tags = useMemo(() => tagCounts(byOwner), [byOwner])
  const hasShared = !!recipes && !!user && recipes.some((r) => r.owner_id !== user.id)
  const filtering = !!query || selectedTags.length > 0 || selectedDiets.length > 0
  const dietsInUse = DIETS.filter((d) => byOwner.some((r) => (r.diet ?? []).includes(d.key)))
  const urls = useSignedUrls(visible.map(coverThumbPath))

  function toggleParam(key: 'tag' | 'diet', value: string) {
    update((p) => {
      const current = p.getAll(key)
      p.delete(key)
      const next = current.includes(value) ? current.filter((t) => t !== value) : [...current, value]
      next.forEach((t) => p.append(key, t))
    })
  }
  const toggleTag = (tag: string) => toggleParam('tag', tag)

  const shownTags = showAllTags
    ? tags.filter(([t]) => !tagSearch || t.includes(tagSearch.trim().toLowerCase()))
    : tags.slice(0, VISIBLE_TAGS)
  // Keep selected tags visible even when collapsed.
  for (const t of selectedTags) if (!shownTags.some(([name]) => name === t)) shownTags.push([t, 0])

  return (
    <section className="page">
      <div className="page-header">
        <h1>All Recipes</h1>
        <NewRecipeButton />
      </div>

      <WhatsNew />

      {error && <p className="error">{error}</p>}
      {!recipes && !error && <p className="muted">Loading…</p>}

      {recipes?.length === 0 && (
        <div className="empty">
          <h2>No recipes yet</h2>
          <p className="muted">Start with a family favorite. You can add photos and the story behind it.</p>
          <NewRecipeButton label="Add your first recipe" />
        </div>
      )}

      {!!recipes?.length && (
        <>
          <div className="filters">
            <input
              type="search"
              className="search"
              placeholder="Search recipes, ingredients, tags…"
              value={query}
              onChange={(e) => update((p) => (e.target.value ? p.set('q', e.target.value) : p.delete('q')))}
              aria-label="Search recipes"
            />
            <select
              className="select"
              value={sort}
              onChange={(e) => update((p) => (e.target.value === 'recent' ? p.delete('sort') : p.set('sort', e.target.value)))}
              aria-label="Sort"
            >
              {SORTS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>
            {hasShared && (
              <div className="segmented" aria-label="Whose recipes">
                {(['all', 'mine', 'shared'] as Show[]).map((s) => (
                  <button key={s} className={show === s ? 'active' : ''}
                    onClick={() => update((p) => (s === 'all' ? p.delete('show') : p.set('show', s)))}>
                    {s === 'all' ? 'All' : s === 'mine' ? 'Mine' : 'Shared'}
                  </button>
                ))}
              </div>
            )}
          </div>

          {dietsInUse.length > 0 && (
            <div className="tag-filters" aria-label="Diet">
              {dietsInUse.map((d) => (
                <button key={d.key} className={`chip chip-diet ${selectedDiets.includes(d.key) ? 'active' : ''}`}
                  onClick={() => toggleParam('diet', d.key)} aria-pressed={selectedDiets.includes(d.key)}>
                  {d.label}
                </button>
              ))}
            </div>
          )}

          {tags.length > 0 && (
            <div className="tag-filters">
              {showAllTags && (
                <input type="search" className="search search-small" placeholder="Find a tag…" value={tagSearch}
                  onChange={(e) => setTagSearch(e.target.value)} aria-label="Find a tag" autoFocus />
              )}
              {shownTags.map(([tag, count]) => (
                <button key={tag} className={`chip ${selectedTags.includes(tag) ? 'active' : ''}`} onClick={() => toggleTag(tag)}
                  aria-pressed={selectedTags.includes(tag)}>
                  {tag}{count > 0 && <span className="chip-count">{count}</span>}
                </button>
              ))}
              {tags.length > VISIBLE_TAGS && (
                <button className="link-btn" onClick={() => { setShowAllTags((v) => !v); setTagSearch('') }}>
                  {showAllTags ? 'Fewer tags' : `All ${tags.length} tags`}
                </button>
              )}
            </div>
          )}

          {filtering && (
            <p className="muted results-line">
              {visible.length} {visible.length === 1 ? 'recipe' : 'recipes'}
              {' · '}
              <button className="link-btn" onClick={() => update((p) => { p.delete('q'); p.delete('tag'); p.delete('diet') })}>
                Clear filters
              </button>
            </p>
          )}

          {visible.length === 0 ? (
            <div className="empty">
              <h2>No matches</h2>
              <p className="muted">Try fewer words or remove a tag.</p>
            </div>
          ) : (
            <div className="grid">
              {visible.map((r) => {
                const path = coverThumbPath(r)
                const byline = r.owner_id !== user?.id ? people[r.owner_id]?.display_name : undefined
                return <RecipeCard key={r.id} recipe={r} photoUrl={path ? urls[path] : undefined} byline={byline} />
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
