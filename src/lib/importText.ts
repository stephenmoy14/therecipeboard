// Pasted recipe text (from a Google Doc, an email, a website) → a draft.
// Looks for "Ingredients" / "Instructions" style headings; without them,
// lines that start with an amount are ingredients and the rest are steps.

export type RecipeDraft = {
  title: string
  description?: string
  source_name?: string
  source_url?: string
  servings?: number | null
  prep_min?: number | null
  cook_min?: number | null
  ingredients: string[]
  steps: string[]
  tags?: string[]
  images?: File[]
  imagesFromWebsite?: boolean // photos came from someone else's site
}

const INGREDIENT_HEAD = /^(ingredients?|what you('| wi)?ll need|you('| wi)?ll need|shopping list)\b[:\s]*$/i
const STEP_HEAD = /^(instructions?|directions?|method|steps|preparation|how to make( it)?)\b[:\s]*$/i
const NOTE_HEAD = /^(notes?|tips?)\b[:\s]*$/i
const STARTS_WITH_AMOUNT = /^[-*•]?\s*(\d|[½⅓⅔¼¾⅛]|a |an |one |two |three |pinch|dash|handful)/i

function minutesFrom(line: string, label: RegExp): number | null {
  if (!label.test(line)) return null
  let total = 0
  const h = /(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\b/i.exec(line)
  const m = /(\d+)\s*(?:minutes?|mins?|m)\b/i.exec(line)
  if (h) total += parseFloat(h[1]) * 60
  if (m) total += parseInt(m[1], 10)
  return total > 0 ? Math.round(total) : null
}

function clean(line: string): string {
  return line.replace(/^[-*•▢□☐]\s*/, '').replace(/\s+/g, ' ').trim()
}

export function parseRecipeText(text: string): RecipeDraft {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  const draft: RecipeDraft = { title: '', ingredients: [], steps: [] }
  const story: string[] = []
  let section: 'intro' | 'ingredients' | 'steps' | 'notes' = 'intro'
  let sawHeadings = false

  for (const raw of lines) {
    if (!raw) continue
    const line = clean(raw)
    if (!draft.title) {
      draft.title = line.replace(/^#+\s*/, '').slice(0, 200)
      continue
    }
    if (INGREDIENT_HEAD.test(line)) { section = 'ingredients'; sawHeadings = true; continue }
    if (STEP_HEAD.test(line)) { section = 'steps'; sawHeadings = true; continue }
    if (NOTE_HEAD.test(line)) { section = 'notes'; continue }

    const serves = /^(serves|servings|yield|makes)\b[:\s]*(\d+)/i.exec(line)
    if (serves && section === 'intro') { draft.servings = parseInt(serves[2], 10); continue }
    const prep = minutesFrom(line, /^prep(aration)?( time)?\b/i)
    if (prep != null && section === 'intro') { draft.prep_min = prep; continue }
    const cook = minutesFrom(line, /^(cook|bake|baking|cooking)( time)?\b/i)
    if (cook != null && section === 'intro') { draft.cook_min = cook; continue }
    const from = /^(from|source|by)\b[:\s]+(.+)$/i.exec(line)
    if (from && section === 'intro') { draft.source_name = from[2].slice(0, 100); continue }

    if (section === 'ingredients') draft.ingredients.push(line)
    else if (section === 'steps') draft.steps.push(line.replace(/^(?:step\s*)?\d+[.):]\s*/i, ''))
    else if (section === 'notes') story.push(line)
    else story.push(line)
  }

  // No headings: split the body by shape instead.
  if (!sawHeadings) {
    const body = story.splice(0)
    for (const line of body) {
      if (STARTS_WITH_AMOUNT.test(line) && line.length < 90 && !/^\d+[.)]\s/.test(line)) draft.ingredients.push(line)
      else if (/^\d+[.)]\s/.test(line) || line.length >= 60 || draft.ingredients.length) draft.steps.push(line.replace(/^\d+[.)]\s*/, ''))
      else story.push(line)
    }
  }

  if (story.length) draft.description = story.join('\n')
  if (!draft.title) draft.title = 'Untitled recipe'
  return draft
}
