// Ingredient lines: parse free text into the stored shape, and scale for servings.
// `text` always keeps the original line, so anything we can't parse still displays.

export type Ingredient = {
  group: string | null
  qty: number | null
  unit: string | null
  item: string
  note: string | null
  text: string
}

const FRACTION_CHARS: Record<string, number> = {
  '½': 1 / 2, '⅓': 1 / 3, '⅔': 2 / 3, '¼': 1 / 4, '¾': 3 / 4,
  '⅛': 1 / 8, '⅜': 3 / 8, '⅝': 5 / 8, '⅞': 7 / 8, '⅕': 1 / 5,
}
const FRAC = '[½⅓⅔¼¾⅛⅜⅝⅞⅕]'

// alias → canonical unit. "T" = tablespoon and "t" = teaspoon, so case matters for those two.
const UNIT_ALIASES: Record<string, string> = {
  cup: 'cup', cups: 'cup', c: 'cup',
  tablespoon: 'tbsp', tablespoons: 'tbsp', tbsp: 'tbsp', tbs: 'tbsp', tbl: 'tbsp', T: 'tbsp',
  teaspoon: 'tsp', teaspoons: 'tsp', tsp: 'tsp', t: 'tsp',
  ounce: 'oz', ounces: 'oz', oz: 'oz',
  pound: 'lb', pounds: 'lb', lb: 'lb', lbs: 'lb',
  gram: 'g', grams: 'g', g: 'g',
  kilogram: 'kg', kilograms: 'kg', kg: 'kg',
  milliliter: 'ml', milliliters: 'ml', ml: 'ml',
  liter: 'l', liters: 'l', litre: 'l', litres: 'l', l: 'l',
  pint: 'pint', pints: 'pint', pt: 'pint',
  quart: 'quart', quarts: 'quart', qt: 'quart',
  pinch: 'pinch', pinches: 'pinch', dash: 'dash', dashes: 'dash',
  clove: 'clove', cloves: 'clove',
  can: 'can', cans: 'can',
  package: 'package', packages: 'package', pkg: 'package',
  stick: 'stick', sticks: 'stick',
  slice: 'slice', slices: 'slice',
}
const PLURAL_UNITS = new Set(['cup', 'pint', 'quart', 'pinch', 'dash', 'clove', 'can', 'package', 'stick', 'slice'])
const METRIC = new Set(['g', 'kg', 'ml', 'l'])

function readQty(s: string): { qty: number; rest: string } | null {
  let m: RegExpMatchArray | null
  if ((m = s.match(/^(\d+)\s+(\d+)\/(\d+)/))) return { qty: +m[1] + +m[2] / +m[3], rest: s.slice(m[0].length) }
  if ((m = s.match(/^(\d+)\/(\d+)/))) return { qty: +m[1] / +m[2], rest: s.slice(m[0].length) }
  if ((m = s.match(new RegExp(`^(\\d+)\\s*(${FRAC})`)))) return { qty: +m[1] + FRACTION_CHARS[m[2]], rest: s.slice(m[0].length) }
  if ((m = s.match(new RegExp(`^(${FRAC})`)))) return { qty: FRACTION_CHARS[m[1]], rest: s.slice(m[0].length) }
  if ((m = s.match(/^(\d+(?:\.\d+)?)/))) return { qty: +m[1], rest: s.slice(m[0].length) }
  return null
}

export function isGroupHeader(line: string): string | null {
  const hash = line.match(/^#+\s*(.+)$/)
  if (hash) return hash[1].trim()
  if (line.endsWith(':') && !/^\d|^[½⅓⅔¼¾⅛⅜⅝⅞⅕]/.test(line)) return line.slice(0, -1).trim()
  return null
}

export function parseIngredientLine(raw: string, group: string | null): Ingredient {
  const text = raw.trim().replace(/^[-*•]\s*/, '')
  const base: Ingredient = { group, qty: null, unit: null, item: text, note: null, text }

  const q = readQty(text)
  if (!q) return base
  // Ranges like "2-3 cloves" or "1 to 2 cups" stay unscaled.
  if (/^\s*(?:-|–|to\b)\s*\d/.test(q.rest)) return base

  let rest = q.rest.trim()
  let unit: string | null = null
  const u = rest.match(/^([A-Za-z]+)\.?(?=\s|$)/)
  if (u) {
    const word = u[1]
    // Exact match first so "T" (tablespoon) and "t" (teaspoon) stay distinct.
    const canonical = UNIT_ALIASES[word] ?? UNIT_ALIASES[word.toLowerCase()]
    if (canonical) {
      unit = canonical
      rest = rest.slice(u[0].length).trim().replace(/^of\s+/i, '')
    }
  }

  const comma = rest.indexOf(',')
  const item = (comma >= 0 ? rest.slice(0, comma) : rest).trim()
  const note = comma >= 0 ? rest.slice(comma + 1).trim() || null : null
  return { group, qty: q.qty, unit, item: item || text, note, text }
}

export function parseIngredients(block: string): Ingredient[] {
  const out: Ingredient[] = []
  let group: string | null = null
  for (const rawLine of block.split('\n')) {
    const line = rawLine.trim()
    if (!line) continue
    const header = isGroupHeader(line)
    if (header) {
      group = header
      continue
    }
    out.push(parseIngredientLine(line, group))
  }
  return out
}

export function ingredientsToText(list: Ingredient[]): string {
  const lines: string[] = []
  let group: string | null = null
  for (const ing of list) {
    if (ing.group !== group) {
      if (ing.group) lines.push(`${lines.length ? '\n' : ''}${ing.group}:`)
      group = ing.group
    }
    lines.push(ing.text)
  }
  return lines.join('\n')
}

const NICE_FRACTIONS: [number, string][] = [
  [0, ''], [1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [3 / 8, '⅜'], [1 / 2, '½'],
  [5 / 8, '⅝'], [2 / 3, '⅔'], [3 / 4, '¾'], [7 / 8, '⅞'], [1, ''],
]

export function formatQty(n: number, unit: string | null = null): string {
  if (unit && METRIC.has(unit)) return n >= 10 ? String(Math.round(n)) : String(Math.round(n * 10) / 10)
  if (n >= 10) return String(Math.round(n))
  let whole = Math.floor(n)
  const frac = n - whole
  let best = NICE_FRACTIONS[0]
  for (const f of NICE_FRACTIONS) if (Math.abs(f[0] - frac) < Math.abs(best[0] - frac)) best = f
  if (best[0] === 1) {
    whole += 1
    best = NICE_FRACTIONS[0]
  }
  if (whole === 0 && !best[1]) return String(Math.round(n * 100) / 100)
  return [whole || '', best[1]].filter(Boolean).join(' ')
}

export function scaledText(ing: Ingredient, factor: number): string {
  if (factor === 1 || ing.qty == null) return ing.text
  const qty = ing.qty * factor
  const unit = ing.unit ? (PLURAL_UNITS.has(ing.unit) && qty > 1 ? `${ing.unit}s` : ing.unit) : null
  return [formatQty(qty, ing.unit), unit, ing.item].filter(Boolean).join(' ') + (ing.note ? `, ${ing.note}` : '')
}

export type Step = { text: string }

export function parseSteps(block: string): Step[] {
  return block
    .split('\n')
    .map((l) => l.trim().replace(/^(?:step\s*)?\d+[.):]\s*/i, ''))
    .filter(Boolean)
    .map((text) => ({ text }))
}

export function parseTags(value: string): string[] {
  const seen = new Set<string>()
  for (const t of value.split(',')) {
    const tag = t.trim().toLowerCase().replace(/^#/, '')
    if (tag) seen.add(tag)
  }
  return [...seen].slice(0, 20)
}

// ---- Row editor ----------------------------------------------------------
// The editor shows one row per ingredient or step; section rows ("Crust")
// group the ingredients below them. Saved data is unchanged.

export type Row = { id: string; kind: 'item' | 'section'; text: string }

const newId = () => Math.random().toString(36).slice(2, 10)
export const newRow = (kind: Row['kind'] = 'item', text = ''): Row => ({ id: newId(), kind, text })

export function ingredientsToRows(list: Ingredient[]): Row[] {
  const rows: Row[] = []
  let group: string | null = null
  for (const ing of list) {
    if (ing.group !== group) {
      if (ing.group) rows.push(newRow('section', ing.group))
      group = ing.group
    }
    rows.push(newRow('item', ing.text))
  }
  return rows
}

export function rowsToIngredients(rows: Row[]): Ingredient[] {
  const out: Ingredient[] = []
  let group: string | null = null
  for (const row of rows) {
    const text = row.text.trim()
    if (row.kind === 'section') {
      group = text.replace(/:$/, '') || null
      continue
    }
    if (text) out.push(parseIngredientLine(text, group))
  }
  return out
}

export const stepsToRows = (steps: Step[]): Row[] => steps.map((s) => newRow('item', s.text))

export function rowsToSteps(rows: Row[]): Step[] {
  return rows
    .filter((r) => r.kind === 'item')
    .map((r) => r.text.trim().replace(/^(?:step\s*)?\d+[.):]\s*/i, ''))
    .filter(Boolean)
    .map((text) => ({ text }))
}

// Lines pasted or imported → rows. "Crust:" or "# Crust" become section rows
// when sections are allowed; list markers and step numbers are stripped.
export function linesToRows(lines: string[], allowSections: boolean): Row[] {
  const rows: Row[] = []
  for (const raw of lines) {
    const line = raw.trim().replace(/^[-*•▢□☐]\s*/, '')
    if (!line) continue
    const header = allowSections ? isGroupHeader(line) : null
    if (header) rows.push(newRow('section', header))
    else rows.push(newRow('item', allowSections ? line : line.replace(/^(?:step\s*)?\d+[.):]\s*/i, '')))
  }
  return rows
}
