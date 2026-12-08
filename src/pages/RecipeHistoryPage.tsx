import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { toast } from '../components/Toast'
import type { Ingredient, Step } from '../lib/ingredients'
import { getRecipe } from '../lib/recipes'
import { db } from '../lib/supabase'
import type { RecipeWithPhotos } from '../lib/types'
import { errorMessage } from '../lib/errors'

type Version = {
  id: string
  title: string
  description: string | null
  source_name: string | null
  servings: number | null
  prep_min: number | null
  cook_min: number | null
  ingredients: Ingredient[]
  steps: Step[]
  tags: string[]
  edited_at: string
}

const FIELDS = ['title', 'description', 'source_name', 'servings', 'prep_min', 'cook_min', 'ingredients', 'steps', 'tags'] as const

function changedFields(a: Version | RecipeWithPhotos, b: Version | RecipeWithPhotos): string[] {
  const label: Record<(typeof FIELDS)[number], string> = {
    title: 'title', description: 'story', source_name: '“from”', servings: 'servings', prep_min: 'prep time',
    cook_min: 'cook time', ingredients: 'ingredients', steps: 'steps', tags: 'tags',
  }
  return FIELDS.filter((f) => JSON.stringify(a[f]) !== JSON.stringify(b[f])).map((f) => label[f])
}

function when(iso: string) {
  return new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

// Owner-only: earlier versions of a recipe, with restore. Restoring saves the
// current version into history first, so nothing is ever lost.
export function RecipeHistoryPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()
  const [recipe, setRecipe] = useState<RecipeWithPhotos | null | undefined>(undefined)
  const [versions, setVersions] = useState<Version[] | null>(null)
  const [open, setOpen] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)

  const load = useCallback(async () => {
    const r = await getRecipe(id)
    setRecipe(r)
    if (!r) return
    const { data, error } = await db
      .from('recipe_versions')
      .select('*')
      .eq('recipe_id', id)
      .order('created_at', { ascending: false })
    if (error) throw error
    setVersions((data ?? []) as Version[])
  }, [id])

  useEffect(() => {
    load().catch((e: Error) => toast(e.message, 'error'))
  }, [load])

  if (recipe === undefined) return <p className="muted page">Loading…</p>
  if (!recipe || recipe.owner_id !== user?.id) {
    return <section className="page"><p className="muted">Only the recipe's owner can see its history.</p></section>
  }

  async function restore(v: Version) {
    if (!confirm(`Restore the version from ${when(v.edited_at)}? The current version will be kept in history.`)) return
    setRestoring(true)
    try {
      const { error } = await db
        .from('recipes')
        .update(Object.fromEntries(FIELDS.map((f) => [f, v[f]])))
        .eq('id', id)
      if (error) throw error
      toast('Version restored')
      navigate(`/recipes/${id}`)
    } catch (e) {
      toast(errorMessage(e), 'error')
      setRestoring(false)
    }
  }

  // Each version is what the recipe looked like until `edited_at`. Compare it
  // with the version that replaced it (the newer neighbor, or the current recipe).
  return (
    <section className="page narrow-wide">
      <Link to={`/recipes/${id}`} className="link">← {recipe.title}</Link>
      <h1>History</h1>
      <p className="muted">Every time the recipe is edited, the previous version is saved here (up to 50).</p>

      <ul className="history">
        <li className="history-item current">
          <div>
            <strong>Current version</strong>
            <span className="muted block">Last edited {when(recipe.updated_at)}</span>
          </div>
        </li>
        {versions?.length === 0 && <li className="muted">No earlier versions yet.</li>}
        {versions?.map((v, i) => {
          const newer = i === 0 ? recipe : versions[i - 1]
          const changes = changedFields(v, newer)
          return (
            <li key={v.id} className="history-item">
              <div className="history-row">
                <div>
                  <strong>{v.title}</strong>
                  <span className="muted block">
                    Until {when(v.edited_at)}{changes.length > 0 && ` · then changed: ${changes.join(', ')}`}
                  </span>
                </div>
                <div className="row">
                  <button className="btn btn-small" onClick={() => setOpen(open === v.id ? null : v.id)}>
                    {open === v.id ? 'Hide' : 'View'}
                  </button>
                  <button className="btn btn-small" disabled={restoring} onClick={() => restore(v)}>Restore</button>
                </div>
              </div>
              {open === v.id && (
                <div className="history-body">
                  {v.description && <p className="recipe-story">{v.description}</p>}
                  <p className="muted">
                    {[v.source_name && `From ${v.source_name}`, v.servings && `Serves ${v.servings}`,
                      v.prep_min && `Prep ${v.prep_min} min`, v.cook_min && `Cook ${v.cook_min} min`,
                      v.tags.length > 0 && `Tags: ${v.tags.join(', ')}`].filter(Boolean).join(' · ')}
                  </p>
                  <div className="print-columns">
                    <div>
                      <h3>Ingredients</h3>
                      <ul>{v.ingredients.map((ing, j) => <li key={j}>{ing.text}</li>)}</ul>
                    </div>
                    <div>
                      <h3>Steps</h3>
                      <ol>{v.steps.map((s, j) => <li key={j}>{s.text}</li>)}</ol>
                    </div>
                  </div>
                </div>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
