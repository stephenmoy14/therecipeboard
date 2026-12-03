import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { RecipeCard, coverThumbPath } from '../components/RecipeCard'
import { listMyRecipes } from '../lib/recipes'
import type { RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

// For now: the recipes you own. Step 4 adds search and tags; step 6 adds
// recipes from cookbooks shared with you.
export function AllRecipesPage() {
  const { user } = useAuth()
  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    listMyRecipes(user.id)
      .then(setRecipes)
      .catch((e: Error) => setError(e.message))
  }, [user])

  const urls = useSignedUrls((recipes ?? []).map(coverThumbPath))

  return (
    <section className="page">
      <div className="page-header">
        <h1>All Recipes</h1>
        <Link to="/recipes/new" className="btn btn-primary">+ New recipe</Link>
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
        <div className="grid">
          {recipes.map((r) => {
            const path = coverThumbPath(r)
            return <RecipeCard key={r.id} recipe={r} photoUrl={path ? urls[path] : undefined} />
          })}
        </div>
      )}
    </section>
  )
}
