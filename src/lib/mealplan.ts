import { db } from './supabase'
import { SITE_URL } from './site'

export type Meal = 'breakfast' | 'lunch' | 'dinner' | 'snack'
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner', 'snack']
export const MEAL_LABEL: Record<Meal, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' }
// Default calendar times (local), 1 hour long.
const MEAL_HOUR: Record<Meal, number> = { breakfast: 8, lunch: 12, snack: 15, dinner: 18 }

export type PlanEntry = {
  id: string
  day: string // YYYY-MM-DD
  meal: Meal
  recipe_id: string | null
  note: string | null
  added_to_groceries: boolean
  recipes: { id: string; title: string } | null
}

// ---- dates (local, no time zones involved) ----
export function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
export function fromISODate(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}
export function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(x.getDate() + n)
  return x
}
export function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const offset = (x.getDay() + 6) % 7 // Monday = 0
  return addDays(x, -offset)
}

// ---- data ----
export async function listPlan(from: string, to: string): Promise<PlanEntry[]> {
  const query = (cols: string) => db.from('meal_plan').select(cols).gte('day', from).lte('day', to).order('day').order('created_at')
  let { data, error } = await query('id, day, meal, recipe_id, note, added_to_groceries, recipes(id, title)')
  // Before the "on grocery list" migration has run, load the plan without it.
  if (error?.code === '42703') ({ data, error } = await query('id, day, meal, recipe_id, note, recipes(id, title)'))
  if (error) throw error
  const order = (m: Meal) => MEALS.indexOf(m)
  return ((data ?? []) as unknown as PlanEntry[])
    .map((e) => ({ ...e, added_to_groceries: !!e.added_to_groceries }))
    .sort((a, b) => a.day.localeCompare(b.day) || order(a.meal) - order(b.meal))
}

export async function addToPlan(entry: { day: string; meal: Meal; recipe_id?: string | null; note?: string | null }) {
  const { error } = await db.from('meal_plan').insert({
    day: entry.day,
    meal: entry.meal,
    recipe_id: entry.recipe_id ?? null,
    note: entry.note?.trim() || null,
  })
  if (error) throw error
}

// Remember that these meals' ingredients are on the grocery list.
export async function markAddedToGroceries(ids: string[]) {
  if (!ids.length) return
  const { error } = await db.from('meal_plan').update({ added_to_groceries: true }).in('id', ids)
  if (error) throw error
}

export async function removeFromPlan(id: string) {
  const { error } = await db.from('meal_plan').delete().eq('id', id)
  if (error) throw error
}

// ---- calendar ----
function entryTitle(e: PlanEntry): string {
  return `${MEAL_LABEL[e.meal]}: ${e.recipes?.title ?? e.note ?? 'Meal'}`
}
function stamp(day: string, hour: number): string {
  return `${day.replace(/-/g, '')}T${String(hour).padStart(2, '0')}0000`
}
function entryLink(e: PlanEntry): string | null {
  return e.recipes ? `${SITE_URL}/recipes/${e.recipes.id}` : null
}

// "Add to Google Calendar" link: opens Google Calendar with the event filled in.
// No Google permissions needed; the person saves it themselves.
export function googleCalendarUrl(e: PlanEntry): string {
  const hour = MEAL_HOUR[e.meal]
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: entryTitle(e),
    dates: `${stamp(e.day, hour)}/${stamp(e.day, hour + 1)}`,
    ctz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    details: [e.note && e.recipes ? e.note : null, entryLink(e)].filter(Boolean).join('\n\n'),
  })
  return `https://calendar.google.com/calendar/render?${params}`
}

function icsEscape(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
}

// A calendar file (.ics) for a list of entries — opens in Google Calendar,
// Apple Calendar, Outlook. Times are "floating": local time wherever you are.
export function buildIcs(entries: PlanEntry[]): string {
  const now = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Recipe Board//Meal plan//EN', 'CALSCALE:GREGORIAN']
  for (const e of entries) {
    const hour = MEAL_HOUR[e.meal]
    const link = entryLink(e)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@therecipeboard`,
      `DTSTAMP:${now}`,
      `DTSTART:${stamp(e.day, hour)}`,
      `DTEND:${stamp(e.day, hour + 1)}`,
      `SUMMARY:${icsEscape(entryTitle(e))}`,
      ...(link ? [`URL:${link}`, `DESCRIPTION:${icsEscape(link)}`] : []),
      'END:VEVENT',
    )
  }
  lines.push('END:VCALENDAR')
  return lines.join('\r\n') + '\r\n'
}

export function downloadIcs(entries: PlanEntry[], filename: string) {
  const blob = new Blob([buildIcs(entries)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
