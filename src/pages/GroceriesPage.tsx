import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../components/Icon'
import { Menu, MenuItem } from '../components/Menu'
import { toast } from '../components/Toast'
import {
  AISLES, addGroceries, aisleFor, listGroceries, mergeIngredients, removeGroceries, setChecked, type GroceryItem,
} from '../lib/groceries'
import { addDays, listPlan, markAddedToGroceries, startOfWeek, toISODate } from '../lib/mealplan'
import { getRecipe } from '../lib/recipes'

// Your grocery list, grouped by store aisle. Ticked items drop to the bottom
// of their aisle until you clear them.
export function GroceriesPage() {
  const [items, setItems] = useState<GroceryItem[] | null>(null)
  const [newItem, setNewItem] = useState('')
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    try {
      setItems(await listGroceries())
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
      setItems([])
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  async function addTyped(e: FormEvent) {
    e.preventDefault()
    const text = newItem.trim()
    if (!text) return
    setNewItem('')
    try {
      await addGroceries([{ text, aisle: aisleFor(text), recipe_id: null }])
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  async function toggle(item: GroceryItem) {
    setItems((cur) => cur?.map((i) => (i.id === item.id ? { ...i, checked: !i.checked } : i)) ?? cur)
    try {
      await setChecked(item.id, !item.checked)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
      await load()
    }
  }

  async function addWeek(offsetWeeks: number) {
    setBusy(true)
    try {
      const start = addDays(startOfWeek(new Date()), offsetWeeks * 7)
      const week = offsetWeeks ? 'next week' : 'this week'
      const planned = (await listPlan(toISODate(start), toISODate(addDays(start, 6)))).filter((p) => p.recipe_id)
      if (!planned.length) {
        toast(`No recipes planned ${week} yet.`)
        return
      }
      // Only meals that aren't on the list yet, unless you ask to add them all again.
      let plan = planned.filter((p) => !p.added_to_groceries)
      if (!plan.length) {
        if (!confirm(`All of ${week}'s meals are already on your list. Add them again?`)) return
        plan = planned
      }
      const recipeIds = [...new Set(plan.map((p) => p.recipe_id as string))]
      const recipes = (await Promise.all(recipeIds.map(getRecipe))).filter((r) => r !== null)
      // A recipe planned twice counts twice.
      const parts = recipes.flatMap((r) => {
        const times = plan.filter((p) => p.recipe_id === r!.id).length
        return r!.ingredients.map((ing) => ({ ing, factor: times, recipeId: r!.id }))
      })
      const drafts = mergeIngredients(parts)
      await addGroceries(drafts)
      await markAddedToGroceries(plan.map((p) => p.id))
      const meals = plan.length === 1 ? '1 meal' : `${plan.length} meals`
      const skipped = planned.length - plan.length
      toast(`Added ${drafts.length} items from ${meals}${skipped ? ` (${skipped} already on your list)` : ''}`)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(false)
    }
  }

  async function clear(which: 'checked' | 'all') {
    const ids = (items ?? []).filter((i) => which === 'all' || i.checked).map((i) => i.id)
    if (!ids.length) return
    if (which === 'all' && !confirm('Clear the whole list?')) return
    try {
      await removeGroceries(ids)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  async function removeOne(item: GroceryItem) {
    try {
      await removeGroceries([item.id])
      setItems((cur) => cur?.filter((i) => i.id !== item.id) ?? cur)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  const left = (items ?? []).filter((i) => !i.checked).length

  return (
    <section className="page narrow-wide">
      <div className="page-header">
        <div>
          <h1>Grocery list</h1>
          {items && <p className="muted page-sub">{left} to get{items.length > left ? ` · ${items.length - left} done` : ''}</p>}
        </div>
        <div className="header-actions">
          <button className="btn btn-primary" disabled={busy} onClick={() => addWeek(0)}>
            <Icon name="calendar" /><span>{busy ? 'Adding…' : "Add this week's meals"}</span>
          </button>
          <Menu>
            <MenuItem icon="calendar" onClick={() => addWeek(1)}>Add next week's meals</MenuItem>
            <MenuItem icon="x" onClick={() => clear('checked')}>Clear ticked items</MenuItem>
            <MenuItem icon="trash" danger onClick={() => clear('all')}>Clear the whole list</MenuItem>
          </Menu>
        </div>
      </div>

      <form onSubmit={addTyped} className="grocery-add">
        <input value={newItem} onChange={(e) => setNewItem(e.target.value)} placeholder="Add an item, e.g. paper towels"
          aria-label="Add an item" maxLength={200} />
        <button className="btn" disabled={!newItem.trim()}><Icon name="plus" /><span className="btn-label">Add</span></button>
      </form>

      {!items && <p className="muted">Loading…</p>}
      {items?.length === 0 && (
        <div className="empty">
          <h2>Your list is empty</h2>
          <p className="muted">
            Add this week's meals from your <Link to="/plan" className="link">meal plan</Link>, add a recipe's ingredients
            from its ⋯ menu, or type items above.
          </p>
        </div>
      )}

      {AISLES.map((aisle) => {
        const inAisle = (items ?? []).filter((i) => i.aisle === aisle.key)
        if (!inAisle.length) return null
        const sorted = [...inAisle.filter((i) => !i.checked), ...inAisle.filter((i) => i.checked)]
        return (
          <div key={aisle.key} className="aisle">
            <h2>{aisle.label}</h2>
            <ul className="grocery-list">
              {sorted.map((item) => (
                <li key={item.id} className={item.checked ? 'done' : ''}>
                  <label>
                    <input type="checkbox" checked={item.checked} onChange={() => toggle(item)} />
                    <span>{item.text}</span>
                  </label>
                  {item.recipe_id && (
                    <Link to={`/recipes/${item.recipe_id}`} className="grocery-from" title="From this recipe" aria-label="Open the recipe">
                      <Icon name="book" size={14} />
                    </Link>
                  )}
                  <button className="btn btn-icon btn-small btn-ghost" onClick={() => removeOne(item)} aria-label={`Remove ${item.text}`} title="Remove">
                    <Icon name="x" size={14} />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
    </section>
  )
}
