import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { getProfileCards, listAllRecipes } from '../lib/recipes'
import { hasAllTags, matchesQuery, score, sortRecipes, tagCounts, type SortKey } from '../lib/search'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

type Show = 'all' | 'mine' | 'shared'
const SORTS: { key: SortKey; label: string }[] = [
  { key: 'recent', label: 'Recently updated' },
  { key: 'az', label: 'A–Z' },
  { key: 'quickest', label: 'Quickest' },
]
const VISIBLE_TAGS = 12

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
    const filtered = byOwner.filter((r) => hasAllTags(r, selectedTags) && matchesQuery(r, query))
    const sorted = sortRecipes(filtered, sort)
    // While searching, best matches first (stable within equal scores).
    return query.trim() ? [...sorted].sort((a, b) => score(b, query) - score(a, query)) : sorted
    // selectedTags is a fresh array each render; compare by value.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byOwner, query, sort, selectedTags.join('|')])

  const tags = useMemo(() => tagCounts(byOwner), [byOwner])
  const hasShared = !!recipes && !!user && recipes.some((r) => r.owner_id !== user.id)
  const filtering = !!query || selectedTags.length > 0
  const urls = useSignedUrls(visible.map(coverThumbPath))

  function toggleTag(tag: string) {
    update((p) => {
      const current = p.getAll('tag')
      p.delete('tag')
      const next = current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]
      next.forEach((t) => p.append('tag', t))
    })
  }

  const shownTags = showAllTags ? [...tags] : tags.slice(0, VISIBLE_TAGS)
  // Keep selected tags visible even when collapsed.
  for (const t of selectedTags) if (!shownTags.some(([name]) => name === t)) shownTags.push([t, 0])

  return (
    <section className="page">
      <div className="page-header">
        <h1>All Recipes</h1>
        <div className="row wrap">
          <Link to="/recipes/import?tab=scan" className="btn">📷 From photo or link</Link>
          <Link to="/recipes/new" className="btn btn-primary">+ New recipe</Link>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!recipes && !error && <p className="muted">Loading…</p>}

      {recipes?.length === 0 && (
        <div className="empty">
          <h2>No recipes yet</h2>
          <p className="muted">Start with a family favorite. You can add photos and the story behind it.</p>
          <Link to="/recipes/new" className="btn btn-primary">Add your first recipe</Link>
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

          {tags.length > 0 && (
            <div className="tag-filters">
              {shownTags.map(([tag, count]) => (
                <button key={tag} className={`chip ${selectedTags.includes(tag) ? 'active' : ''}`} onClick={() => toggleTag(tag)}
                  aria-pressed={selectedTags.includes(tag)}>
                  {tag}{count > 0 && <span className="chip-count">{count}</span>}
                </button>
              ))}
              {tags.length > VISIBLE_TAGS && (
                <button className="link-btn" onClick={() => setShowAllTags((v) => !v)}>
                  {showAllTags ? 'Fewer tags' : `All ${tags.length} tags`}
                </button>
              )}
            </div>
          )}

          {filtering && (
            <p className="muted results-line">
              {visible.length} {visible.length === 1 ? 'recipe' : 'recipes'}
              {' · '}
              <button className="link-btn" onClick={() => update((p) => { p.delete('q'); p.delete('tag') })}>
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
