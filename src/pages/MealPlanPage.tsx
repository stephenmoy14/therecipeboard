import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { AddToPlanModal } from '../components/AddToPlan'
import { toast } from '../components/Toast'
import {
  MEAL_LABEL, addDays, downloadIcs, fromISODate, googleCalendarUrl, listPlan, removeFromPlan, startOfWeek, toISODate,
  type PlanEntry,
} from '../lib/mealplan'

export function MealPlanPage() {
  const [params, setParams] = useSearchParams()
  const weekStart = startOfWeek(params.get('week') ? fromISODate(params.get('week')!) : new Date())
  const weekKey = toISODate(weekStart)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))
  const today = toISODate(new Date())

  const [entries, setEntries] = useState<PlanEntry[] | null>(null)
  const [addingDay, setAddingDay] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      const start = fromISODate(weekKey)
      setEntries(await listPlan(weekKey, toISODate(addDays(start, 6))))
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }, [weekKey])

  useEffect(() => {
    setEntries(null)
    load()
  }, [load])

  function goWeek(delta: number) {
    const next = new URLSearchParams(params)
    next.set('week', toISODate(addDays(weekStart, delta * 7)))
    setParams(next, { replace: true })
  }

  async function remove(e: PlanEntry) {
    try {
      await removeFromPlan(e.id)
      await load()
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), 'error')
    }
  }

  const range = `${weekStart.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${addDays(weekStart, 6).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}`

  return (
    <section className="page">
      <div className="page-header">
        <div>
          <h1>Meal Plan</h1>
          <p className="muted page-sub">{range}</p>
        </div>
        <div className="row wrap">
          <button className="btn btn-small" onClick={() => goWeek(-1)} aria-label="Previous week">←</button>
          <button className="btn btn-small" onClick={() => setParams({}, { replace: true })}>This week</button>
          <button className="btn btn-small" onClick={() => goWeek(1)} aria-label="Next week">→</button>
          {!!entries?.length && (
            <Link to="/groceries" className="btn btn-small" title="Open the grocery list to add this week's meals">
              Grocery list
            </Link>
          )}
          {!!entries?.length && (
            <button className="btn btn-small" onClick={() => downloadIcs(entries, `meal-plan-${weekKey}.ics`)}
              title="A calendar file for Google Calendar, Apple Calendar or Outlook">
              📅 Download week
            </button>
          )}
        </div>
      </div>

      <div className="week">
        {days.map((d) => {
          const key = toISODate(d)
          const dayEntries = (entries ?? []).filter((e) => e.day === key)
          return (
            <div key={key} className={`week-day ${key === today ? 'today' : ''}`}>
              <div className="week-day-head">
                <strong>{d.toLocaleDateString(undefined, { weekday: 'short' })}</strong>
                <span className="muted">{d.getDate()}</span>
              </div>
              <ul>
                {dayEntries.map((e) => (
                  <li key={e.id} className="plan-entry">
                    <span className="plan-meal">{MEAL_LABEL[e.meal]}</span>
                    {e.recipes
                      ? <Link to={`/recipes/${e.recipes.id}`} className="plan-title">{e.recipes.title}</Link>
                      : <span className="plan-title">{e.recipe_id ? 'Recipe no longer available' : e.note}</span>}
                    {e.recipes && e.note && <span className="muted hint">{e.note}</span>}
                    {e.recipes && e.added_to_groceries && <span className="plan-on-list">On grocery list</span>}
                    <span className="plan-actions">
                      <a href={googleCalendarUrl(e)} target="_blank" rel="noreferrer" title="Add to Google Calendar">📅</a>
                      <button onClick={() => remove(e)} aria-label="Remove from plan">✕</button>
                    </span>
                  </li>
                ))}
              </ul>
              <button className="link-btn plan-add" onClick={() => setAddingDay(key)}>+ Add</button>
            </div>
          )
        })}
      </div>
      <p className="muted hint">📅 opens Google Calendar with the meal filled in. “Download week” gives a file any calendar app can import.</p>

      {addingDay && <AddToPlanModal day={addingDay} onClose={() => setAddingDay(null)} onAdded={load} />}
    </section>
  )
}
