import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { addGroceries, isStaple, mergeIngredients } from '../lib/groceries'
import { displayIngredient } from '../lib/units'
import type { Recipe } from '../lib/types'
import { MenuItem } from './Menu'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

// Recipe page ⋯ menu: pick which ingredients go on the grocery list.
// Things most kitchens have (salt, pepper, oil) start unticked.
export function AddToGroceries({ recipe, factor }: { recipe: Recipe; factor: number }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [saving, setSaving] = useState(false)
  if (!user || !recipe.ingredients.length) return null

  function start() {
    setPicked(new Set(recipe.ingredients.map((ing, i) => (isStaple(ing) ? -1 : i)).filter((i) => i >= 0)))
    setOpen(true)
  }

  async function add() {
    setSaving(true)
    try {
      const chosen = recipe.ingredients.filter((_, i) => picked.has(i))
      await addGroceries(mergeIngredients(chosen.map((ing) => ({ ing, factor, recipeId: recipe.id }))))
      toast(`Added ${chosen.length} ${chosen.length === 1 ? 'item' : 'items'} to your grocery list`)
      setOpen(false)
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <MenuItem icon="plus" onClick={start}>Add to grocery list</MenuItem>
      {open && (
        <Modal title="Add to grocery list" onClose={() => setOpen(false)}>
          {factor !== 1 && <p className="muted hint">Amounts are scaled to match the servings you picked.</p>}
          <ul className="picker">
            {recipe.ingredients.map((ing, i) => (
              <li key={i}>
                <label>
                  <input type="checkbox" checked={picked.has(i)} onChange={() => setPicked((cur) => {
                    const next = new Set(cur)
                    if (next.has(i)) next.delete(i)
                    else next.add(i)
                    return next
                  })} />
                  <span className="picker-text">{displayIngredient(ing, factor, 'original')}</span>
                </label>
              </li>
            ))}
          </ul>
          <div className="modal-actions">
            <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
            <button className="btn btn-primary" disabled={!picked.size || saving} onClick={add}>
              {saving ? 'Adding…' : `Add ${picked.size} ${picked.size === 1 ? 'item' : 'items'}`}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
