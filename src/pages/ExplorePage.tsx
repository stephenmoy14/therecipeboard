import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CookbookCard } from '../components/CookbookCard'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { getProfileCards } from '../lib/recipes'
import {
  EXPLORE_PAGE_SIZE, getStats, listPublicCookbooks, popularTags, searchPublicRecipes, type PublicCookbook, type Stats,
} from '../lib/social'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { DIETS } from '../lib/diet'
import { errorMessage } from '../lib/errors'

type ExploreSort = 'new' | 'liked'

function useDebounced<T>(value: T, ms: number): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = window.setTimeout(() => setDebounced(value), ms)
    return () => window.clearTimeout(t)
  }, [value, ms])
  return debounced
}

export function ExplorePage() {
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const selectedTags = params.getAll('tag')
  const tagKey = selectedTags.join('|')
  const selectedDiets = params.getAll('diet')
  const dietKey = selectedDiets.join('|')
  const sort = (params.get('sort') as ExploreSort | null) ?? 'new'
  const debouncedQuery = useDebounced(query, 300)

  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [stats, setStats] = useState<Record<string, Stats>>({})
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [tags, setTags] = useState<[string, number][]>([])
  const [cookbooks, setCookbooks] = useState<PublicCookbook[]>([])
  const [error, setError] = useState<string | null>(null)

  function update(change: (p: URLSearchParams) => void) {
    const next = new URLSearchParams(params)
    change(next)
    setParams(next, { replace: true })
  }

  // Tags and public cookbooks load once.
  useEffect(() => {
    popularTags().then(setTags).catch(() => setTags([]))
    listPublicCookbooks()
      .then(async (list) => {
        setCookbooks(list)
        const cards = await getProfileCards(list.map((c) => c.owner_id))
        setPeople((p) => ({ ...p, ...cards }))
      })
      .catch(() => setCookbooks([]))
  }, [])

  async function enrich(list: RecipeWithPhotos[]) {
    const [s, p] = await Promise.all([getStats(list.map((r) => r.id)), getProfileCards(list.map((r) => r.owner_id))])
    setStats((prev) => ({ ...prev, ...s }))
    setPeople((prev) => ({ ...prev, ...p }))
  }

  // First page whenever the search changes.
  useEffect(() => {
    let cancelled = false
    setError(null)
    searchPublicRecipes({ query: debouncedQuery, tags: tagKey ? tagKey.split('|') : [], diet: dietKey ? dietKey.split('|') : [], sort, offset: 0 })
      .then(async (list) => {
        if (cancelled) return
        setRecipes(list)
        setHasMore(list.length === EXPLORE_PAGE_SIZE)
        await enrich(list)
      })
      .catch((e: Error) => !cancelled && setError(e.message))
    return () => {
      cancelled = true
    }
  }, [debouncedQuery, tagKey, dietKey, sort])

  async function loadMore() {
    if (!recipes) return
    setLoadingMore(true)
    try {
      const more = await searchPublicRecipes({ query: debouncedQuery, tags: selectedTags, diet: selectedDiets, sort, offset: recipes.length })
      setRecipes([...recipes, ...more])
      setHasMore(more.length === EXPLORE_PAGE_SIZE)
      await enrich(more)
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setLoadingMore(false)
    }
  }

  const urls = useSignedUrls([...(recipes ?? []).map(coverThumbPath), ...cookbooks.map((c) => c.cover_thumb)])
  const searching = !!query.trim() || selectedTags.length > 0 || selectedDiets.length > 0

  function toggleParam(key: 'tag' | 'diet', value: string) {
    update((p) => {
      const current = p.getAll(key)
      p.delete(key)
      const next = current.includes(value) ? current.filter((t) => t !== value) : [...current, value]
      next.forEach((t) => p.append(key, t))
    })
  }
  const toggleTag = (tag: string) => toggleParam('tag', tag)

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h1>Explore</h1>
          <p className="muted page-sub">Public recipes and cookbooks from everyone on The Recipe Board.</p>
        </div>
      </div>

      <div className="filters">
        <input type="search" className="search" placeholder="Search public recipes…" value={query} aria-label="Search public recipes"
          onChange={(e) => update((p) => (e.target.value ? p.set('q', e.target.value) : p.delete('q')))} />
        <div className="segmented" aria-label="Sort">
          <button className={sort === 'new' ? 'active' : ''} onClick={() => update((p) => p.delete('sort'))}>Newest</button>
          <button className={sort === 'liked' ? 'active' : ''} onClick={() => update((p) => p.set('sort', 'liked'))}>Most liked</button>
        </div>
      </div>

      <div className="tag-filters" aria-label="Diet">
        {DIETS.map((d) => (
          <button key={d.key} className={`chip chip-diet ${selectedDiets.includes(d.key) ? 'active' : ''}`}
            onClick={() => toggleParam('diet', d.key)} aria-pressed={selectedDiets.includes(d.key)}>
            {d.label}
          </button>
        ))}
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

      {!searching && cookbooks.length > 0 && (
        <div className="explore-section">
          <h2>Public cookbooks</h2>
          <div className="grid">
            {cookbooks.map((c) => (
              <CookbookCard key={c.id} cookbook={c} coverUrl={c.cover_thumb ? urls[c.cover_thumb] : undefined}
                byline={people[c.owner_id]?.display_name} />
            ))}
          </div>
        </div>
      )}

      <div className="explore-section">
        {!searching && cookbooks.length > 0 && <h2>Recipes</h2>}
        {error && <p className="error">{error}</p>}
        {!recipes && !error && <p className="muted">Loading…</p>}

        {recipes?.length === 0 && (
          <div className="empty">
            {searching ? (
              <>
                <h2>No matches</h2>
                <p className="muted">Try fewer words or remove a tag.</p>
              </>
            ) : (
              <>
                <h2>Nothing public yet</h2>
                <p className="muted">When people make recipes public, they show up here.</p>
              </>
            )}
          </div>
        )}

        {!!recipes?.length && (
          <div className="grid">
            {recipes.map((r) => {
              const path = coverThumbPath(r)
              return (
                <RecipeCard key={r.id} recipe={r} photoUrl={path ? urls[path] : undefined}
                  byline={people[r.owner_id]?.display_name} likes={stats[r.id]?.like_count} hidePublicBadge />
              )
            })}
          </div>
        )}

        {hasMore && (
          <div className="load-more">
            <button className="btn" onClick={loadMore} disabled={loadingMore}>{loadingMore ? 'Loading…' : 'Load more'}</button>
          </div>
        )}
      </div>
    </section>
  )
}
