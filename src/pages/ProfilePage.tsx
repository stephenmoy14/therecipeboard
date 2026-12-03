import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { Avatar } from '../components/Avatar'
import { CookbookCard } from '../components/CookbookCard'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { getProfileCards } from '../lib/recipes'
import { getStats, listPublicCookbooks, type PublicCookbook, type Stats } from '../lib/social'
import { db } from '../lib/supabase'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

// /people/:id — a public profile: name, bio, public recipes and cookbooks.
// Private profiles don't have one (except your own preview).
export function ProfilePage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const isMe = user?.id === id

  const [card, setCard] = useState<ProfileCard | null | undefined>(undefined)
  const [recipes, setRecipes] = useState<RecipeWithPhotos[]>([])
  const [cookbooks, setCookbooks] = useState<PublicCookbook[]>([])
  const [stats, setStats] = useState<Record<string, Stats>>({})
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setCard(undefined)
    ;(async () => {
      const cards = await getProfileCards([id])
      const c = cards[id] ?? null
      setCard(c)
      if (!c || (!c.has_profile_page && !isMe)) return

      const { data, error } = await db
        .from('recipes')
        .select('*, recipe_photos(*)')
        .eq('owner_id', id)
        .eq('visibility', 'public')
        .order('created_at', { ascending: false })
      if (error) throw error
      const list = (data ?? []) as RecipeWithPhotos[]
      setRecipes(list)
      setStats(await getStats(list.map((r) => r.id)))
      setCookbooks(await listPublicCookbooks(100, id))
    })().catch((e: Error) => setError(e.message))
  }, [id, isMe])

  const urls = useSignedUrls([...recipes.map(coverThumbPath), ...cookbooks.map((c) => c.cover_thumb)])

  if (error) return <section className="page"><p className="error">{error}</p></section>
  if (card === undefined) return <p className="muted page">Loading…</p>
  if (!card || (!card.has_profile_page && !isMe)) {
    return (
      <section className="page">
        <h1>Profile not available</h1>
        <p className="muted">This person keeps their profile private.</p>
        <Link to="/explore" className="btn">Browse Explore</Link>
      </section>
    )
  }

  return (
    <section className="page">
      {isMe && !card.has_profile_page && (
        <p className="notice">
          Your profile is private, so only you can see this page. <Link to="/settings" className="link">Make it public</Link> to share it.
        </p>
      )}
      <header className="profile-header">
        <Avatar name={card.display_name} url={card.avatar_url} size={88} />
        <div>
          <h1>{card.display_name}</h1>
          {card.bio && <p className="profile-bio">{card.bio}</p>}
          <p className="muted">
            {recipes.length} public {recipes.length === 1 ? 'recipe' : 'recipes'}
            {cookbooks.length > 0 && <> · {cookbooks.length} public {cookbooks.length === 1 ? 'cookbook' : 'cookbooks'}</>}
          </p>
          {isMe && <Link to="/settings" className="btn btn-small">Edit profile</Link>}
        </div>
      </header>

      {cookbooks.length > 0 && (
        <div className="explore-section">
          <h2>Cookbooks</h2>
          <div className="grid">
            {cookbooks.map((c) => <CookbookCard key={c.id} cookbook={c} coverUrl={c.cover_thumb ? urls[c.cover_thumb] : undefined} />)}
          </div>
        </div>
      )}

      <div className="explore-section">
        <h2>Recipes</h2>
        {recipes.length === 0 ? (
          <p className="muted">No public recipes yet.</p>
        ) : (
          <div className="grid">
            {recipes.map((r) => {
              const path = coverThumbPath(r)
              return <RecipeCard key={r.id} recipe={r} photoUrl={path ? urls[path] : undefined} likes={stats[r.id]?.like_count} hidePublicBadge />
            })}
          </div>
        )}
      </div>
    </section>
  )
}
