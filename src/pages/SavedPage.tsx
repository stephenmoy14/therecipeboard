import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Icon } from '../components/Icon'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { toast } from '../components/Toast'
import { getProfileCards } from '../lib/recipes'
import { listSaved, setSaved, type SavedItem } from '../lib/social'
import type { ProfileCard } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

export function SavedPage() {
  const { user } = useAuth()
  const [items, setItems] = useState<SavedItem[] | null>(null)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => {
    if (!user) return
    try {
      const list = await listSaved(user.id)
      setItems(list)
      setPeople(await getProfileCards(list.map((i) => i.recipes?.owner_id ?? '').filter(Boolean)))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [user])

  useEffect(() => {
    load()
  }, [load])

  const urls = useSignedUrls((items ?? []).map((i) => (i.recipes ? coverThumbPath(i.recipes) : null)))

  async function unsave(recipeId: string) {
    if (!user) return
    try {
      await setSaved(user.id, recipeId, false)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  return (
    <section className="page">
      <div className="page-header">
        <h1>Saved</h1>
      </div>

      {error && <p className="error">{error}</p>}
      {!items && !error && <p className="muted">Loading…</p>}

      {items?.length === 0 && (
        <div className="empty">
          <h2>Nothing saved yet</h2>
          <p className="muted">Tap Save on any public recipe to keep it here.</p>
          <Link to="/explore" className="btn btn-primary">Browse Explore</Link>
        </div>
      )}

      {!!items?.length && (
        <div className="grid">
          {items.map((item) => {
            const r = item.recipes
            if (!r) {
              return (
                <div key={item.recipe_id} className="card card-gone">
                  <div className="card-photo"><span className="card-photo-empty" aria-hidden="true"><Icon name="ban" size={34} /></span></div>
                  <div className="card-body">
                    <h3>No longer available</h3>
                    <p className="muted card-byline">The owner deleted it or made it private.</p>
                    <button className="link-btn" onClick={() => unsave(item.recipe_id)}>Remove</button>
                  </div>
                </div>
              )
            }
            const path = coverThumbPath(r)
            return (
              <div key={item.recipe_id} className="card-wrap">
                <RecipeCard recipe={r} photoUrl={path ? urls[path] : undefined}
                  byline={r.owner_id !== user?.id ? people[r.owner_id]?.display_name : undefined} hidePublicBadge />
                <button className="card-remove" onClick={() => unsave(r.id)} aria-label={`Unsave ${r.title}`} title="Remove from Saved"><Icon name="x" size={16} /></button>
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
