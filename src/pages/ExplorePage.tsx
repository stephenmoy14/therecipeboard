import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { getProfileCards } from '../lib/recipes'
import { hasAllTags, matchesQuery, score, tagCounts } from '../lib/search'
import { getStats, listPublicRecipes, type Stats } from '../lib/social'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

type ExploreSort = 'new' | 'liked'
const VISIBLE_TAGS = 15

export function ExplorePage() {
  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [stats, setStats] = useState<Record<string, Stats>>({})
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [error, setError] = useState<string | null>(null)

  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const selectedTags = params.getAll('tag')
  const sort = (params.get('sort') as ExploreSort | null) ?? 'new'

  function update(change: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params)
    change(next)
    setParams(next, { replace: true })
  }

  useEffect(() => {
    listPublicRecipes()
      .then(async (list) => {
        setRecipes(list)
        const [s, p] = await Promise.all([
          getStats(list.map((r) => r.id)),
          getProfileCards(list.map((r) => r.owner_id)),
        ])
        setStats(s)
        setPeople(p)
      })
      .catch((e: Error) => setError(e.message))
  }, [])

  const visible = useMemo(() => {
    const list = (recipes ?? []).filter((r) => hasAllTags(r, selectedTags) && matchesQuery(r, query))
    const likes = (id: string) => stats[id]?.like_count ?? 0
    if (query.trim()) list.sort((a, b) => score(b, query) - score(a, query) || likes(b.id) - likes(a.id))
    else if (sort === 'liked') list.sort((a, b) => likes(b.id) - likes(a.id) || b.created_at.localeCompare(a.created_at))
    return list
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recipes, stats, query, sort, selectedTags.join('|')])

  const tags = useMemo(() => tagCounts(recipes ?? []).slice(0, VISIBLE_TAGS), [recipes])
  const urls = useSignedUrls(visible.map(coverThumbPath))

  function toggleTag(tag: string) {
    update((p) => {
      const current = p.getAll('tag')
      p.delete('tag')
      const next = current.includes(tag) ? current.filter((t) => t !== tag) : [...current, tag]
      next.forEach((t) => p.append('tag', t))
    })
  }

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h1>Explore</h1>
          <p className="muted page-sub">Public recipes from everyone on The Recipe Board.</p>
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      {!recipes && !error && <p className="muted">Loading…</p>}

      {recipes?.length === 0 && (
        <div className="empty">
          <h2>Nothing public yet</h2>
          <p className="muted">When people make recipes public, they show up here. Make one of yours public from its edit page.</p>
        </div>
      )}

      {!!recipes?.length && (
        <>
          <div className="filters">
            <input type="search" className="search" placeholder="Search public recipes…" value={query} aria-label="Search public recipes"
              onChange={(e) => update((p) => (e.target.value ? p.set('q', e.target.value) : p.delete('q')))} />
            {!query && (
              <div className="segmented" aria-label="Sort">
                <button className={sort === 'new' ? 'active' : ''} onClick={() => update((p) => p.delete('sort'))}>Newest</button>
                <button className={sort === 'liked' ? 'active' : ''} onClick={() => update((p) => p.set('sort', 'liked'))}>Most liked</button>
              </div>
            )}
          </div>

          {tags.length > 0 && (
            <div className="tag-filters">
              {tags.map(([tag, count]) => (
                <button key={tag} className={`chip ${selectedTags.includes(tag) ? 'active' : ''}`} onClick={() => toggleTag(tag)}
                  aria-pressed={selectedTags.includes(tag)}>
                  {tag}<span className="chip-count">{count}</span>
                </button>
              ))}
            </div>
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
                return (
                  <RecipeCard key={r.id} recipe={r} photoUrl={path ? urls[path] : undefined}
                    byline={people[r.owner_id]?.display_name} likes={stats[r.id]?.like_count} hidePublicBadge />
                )
              })}
            </div>
          )}
        </>
      )}
    </section>
  )
}
