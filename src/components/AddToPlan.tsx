import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { MEALS, MEAL_LABEL, addToPlan, toISODate, type Meal } from '../lib/mealplan'
import { listAllRecipes } from '../lib/recipes'
import { matchesQuery, sortRecipes } from '../lib/search'
import type { RecipeWithPhotos } from '../lib/types'
import { IconButton } from './Menu'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

// Add a meal to the plan. With `recipe` set (from a recipe page) it only asks
// when; with `day` set (from the plan page) it asks which recipe, or a note.
export function AddToPlanModal({ recipe, day, onClose, onAdded }: {
  recipe?: { id: string; title: string }
  day?: string
  onClose: () => void
  onAdded?: () => void
}) {
  const { user } = useAuth()
  const [date, setDate] = useState(day ?? toISODate(new Date()))
  const [meal, setMeal] = useState<Meal>('dinner')
  const [picked, setPicked] = useState<{ id: string; title: string } | null>(recipe ?? null)
  const [note, setNote] = useState('')
  const [query, setQuery] = useState('')
  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (recipe || !user) return
    listAllRecipes(user.id).then((l) => setRecipes(sortRecipes(l, 'az'))).catch(() => setRecipes([]))
  }, [recipe, user])

  const matches = useMemo(() => (recipes ?? []).filter((r) => matchesQuery(r, query)).slice(0, 30), [recipes, query])

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!picked && !note.trim()) return
    setSaving(true)
    try {
      await addToPlan({ day: date, meal, recipe_id: picked?.id ?? null, note })
      toast(`Added to ${MEAL_LABEL[meal].toLowerCase()} on ${new Date(date + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' })}`)
      onAdded?.()
      onClose()
    } catch (err) {
      toast(errorMessage(err), 'error')
      setSaving(false)
    }
  }

  return (
    <Modal title={recipe ? `Plan ${recipe.title}` : 'Add to meal plan'} onClose={onClose}>
      <form onSubmit={submit} className="stack">
        <div className="field-row two">
          <label className="field">
            <span>Day</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
          </label>
          <label className="field">
            <span>Meal</span>
            <select className="select" value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
              {MEALS.map((m) => <option key={m} value={m}>{MEAL_LABEL[m]}</option>)}
            </select>
          </label>
        </div>

        {!recipe && (
          <>
            {picked ? (
              <div className="row picked">
                <strong>{picked.title}</strong>
                <button type="button" className="link-btn" onClick={() => setPicked(null)}>Change</button>
              </div>
            ) : (
              <div className="field">
                <span>Recipe</span>
                <input type="search" className="search full" placeholder="Search your recipes…" value={query} onChange={(e) => setQuery(e.target.value)} />
                <ul className="picker picker-compact">
                  {matches.map((r) => (
                    <li key={r.id}><button type="button" className="picker-row" onClick={() => setPicked({ id: r.id, title: r.title })}>{r.title}</button></li>
                  ))}
                  {recipes && matches.length === 0 && <li className="muted hint">No matching recipes.</li>}
                </ul>
              </div>
            )}
            <label className="field">
              <span>{picked ? 'Note (optional)' : 'Or just a note'}</span>
              <input value={note} maxLength={200} onChange={(e) => setNote(e.target.value)} placeholder={picked ? 'Double it for guests' : 'Leftovers, takeout, eating out…'} />
            </label>
          </>
        )}

        <div className="modal-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button className="btn btn-primary" disabled={saving || (!picked && !note.trim())}>{saving ? 'Adding…' : 'Add to plan'}</button>
        </div>
      </form>
    </Modal>
  )
}

export function AddToPlanButton({ recipe }: { recipe: { id: string; title: string } }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  if (!user) return null
  return (
    <>
      <IconButton icon="calendar" compact onClick={() => setOpen(true)}>Add to plan</IconButton>
      {open && <AddToPlanModal recipe={recipe} onClose={() => setOpen(false)} />}
    </>
  )
}
