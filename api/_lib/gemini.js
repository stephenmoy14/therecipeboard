// Gemini calls shared by /api/scan and /api/import-url.
import { json } from './auth.js'

export const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
// Used when the main model is overloaded. Lighter and usually less busy.
export const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-lite-latest'
export const geminiConfigured = () => !!process.env.GEMINI_API_KEY

const endpoint = (model) => `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`

const SCHEMA = {
  type: 'OBJECT',
  properties: {
    title: { type: 'STRING' },
    description: { type: 'STRING' },
    source_name: { type: 'STRING' },
    servings: { type: 'INTEGER', nullable: true },
    prep_min: { type: 'INTEGER', nullable: true },
    cook_min: { type: 'INTEGER', nullable: true },
    ingredients: { type: 'ARRAY', items: { type: 'STRING' } },
    steps: { type: 'ARRAY', items: { type: 'STRING' } },
    tags: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['title', 'ingredients', 'steps'],
}

export const RULES = `
Rules:
- Copy the recipe as written. Do not invent, correct or "improve" anything.
- Keep amounts and units exactly as written (e.g. "1 c. sugar", "1/2 tsp").
- ingredients: one ingredient per item. If the recipe groups them (e.g. "Crust", "Filling"), add the group as its own item ending in a colon, like "Crust:".
- steps: one instruction per item. You may split a run-on paragraph into steps, but keep the wording.
- If a word can't be read, write [?] in its place.
- title: the recipe's name, or a short plain name if there isn't one.
- source_name: only if it says whose recipe it is (e.g. "From the kitchen of Mary" → "Mary"); otherwise empty.
- description: any other notes (tips, memories, "double for a crowd"); otherwise empty.
- servings, prep_min, cook_min: only if written; otherwise null. Convert hours to minutes.
- tags: up to 3 lowercase words such as "dessert" or "soup"; may be empty.`

/**
 * Ask Gemini for a recipe. Retries when busy, then falls back to the lighter
 * model. Returns { draft } or { response } (an error Response to send back).
 * @param {object[]} parts  Gemini content parts (text and/or inlineData)
 * @param {number} budgetMs time this call may use
 */
export async function geminiRecipe(parts, budgetMs = 52_000) {
  const body = (thinking) => JSON.stringify({
    contents: [{ role: 'user', parts }],
    // No temperature/top_p/top_k: newer Gemini models reject those parameters.
    // Copying text off an image needs little reasoning; low thinking is much faster.
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: SCHEMA,
      ...(thinking ? { thinkingConfig: { thinkingLevel: 'low' } } : {}),
    },
  })

  // Main model first, capped so the lighter fallback always gets its turn.
  // Busy (503/500): one quick retry. Too slow: go straight to the fallback.
  const plan = [
    { model: MODEL, wait: 0, cap: 30_000 },
    { model: MODEL, wait: 1500, cap: 20_000, onlyIfBusy: true },
    { model: FALLBACK_MODEL, wait: 0, cap: Infinity },
    { model: FALLBACK_MODEL, wait: 2000, cap: Infinity, onlyIfBusy: true },
  ]
  const started = Date.now()
  let res
  let usedModel = MODEL
  let lastWasBusy = false
  let thinking = true
  for (const step of plan) {
    if (step.onlyIfBusy && !lastWasBusy) continue
    if (step.wait) await new Promise((r) => setTimeout(r, step.wait))
    const left = budgetMs - (Date.now() - started)
    if (left < 5_000) break
    usedModel = step.model
    try {
      res = await fetch(endpoint(step.model), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: body(thinking),
        signal: AbortSignal.timeout(Math.min(step.cap, left)),
      })
    } catch {
      console.warn('Gemini timed out', step.model)
      res = undefined
      lastWasBusy = false // slow, not busy: move on to the fallback model
      continue
    }
    // A model that doesn't accept the thinking setting: try again without it.
    if (res.status === 400 && thinking) {
      const detail = await res.clone().text().catch(() => '')
      if (/thinking/i.test(detail)) {
        thinking = false
        try {
          res = await fetch(endpoint(step.model), {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
            body: body(false),
            signal: AbortSignal.timeout(Math.min(step.cap, budgetMs - (Date.now() - started))),
          })
        } catch {
          res = undefined
          continue
        }
      }
    }
    lastWasBusy = [500, 503].includes(res.status)
    if (!lastWasBusy) break
    console.warn('Gemini busy', step.model, res.status)
  }
  if (!res) {
    return { response: json({ error: 'Reading took too long. Try again, or use fewer or more closely cropped images.' }, 504) }
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    console.error('Gemini error', usedModel, res.status, detail.slice(0, 2000))
    let googleMessage = ''
    try { googleMessage = JSON.parse(detail)?.error?.message ?? '' } catch { /* not JSON */ }
    if (res.status === 503 || res.status === 500) {
      return { response: json({ error: 'Google’s reading service is very busy right now. Please try again in a few minutes.' }, 503) }
    }
    if (res.status === 429) return { response: json({ error: 'Too many requests right now. Wait a minute and try again.' }, 429) }
    if (res.status === 400 && /api key/i.test(googleMessage)) return { response: json({ error: 'The Gemini API key isn’t valid. Check GEMINI_API_KEY in Vercel.' }, 502) }
    if (res.status === 403) return { response: json({ error: 'Gemini refused the request (403). Check the API key’s project and restrictions.' }, 502) }
    if (res.status === 404) return { response: json({ error: `Gemini model “${usedModel}” wasn’t found. Set GEMINI_MODEL (or GEMINI_FALLBACK_MODEL) in Vercel to a current model.` }, 502) }
    return { response: json({ error: `Gemini returned an error (${res.status})${googleMessage ? `: ${googleMessage.slice(0, 300)}` : ''}` }, 502) }
  }

  try {
    const data = await res.json()
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
    const d = JSON.parse(text)
    return {
      draft: {
        title: String(d.title || 'Recipe').slice(0, 200),
        description: d.description || '',
        source_name: d.source_name || '',
        servings: Number.isInteger(d.servings) ? d.servings : null,
        prep_min: Number.isInteger(d.prep_min) ? d.prep_min : null,
        cook_min: Number.isInteger(d.cook_min) ? d.cook_min : null,
        ingredients: Array.isArray(d.ingredients) ? d.ingredients.map(String) : [],
        steps: Array.isArray(d.steps) ? d.steps.map(String) : [],
        tags: Array.isArray(d.tags) ? d.tags.map((t) => String(t).toLowerCase()).slice(0, 3) : [],
      },
    }
  } catch (e) {
    console.error('Gemini answer not usable', e)
    return { response: json({ error: 'Gemini answered, but not with a recipe. If the text is tiny, crop closer to the recipe and try again.' }, 502) }
  }
}
