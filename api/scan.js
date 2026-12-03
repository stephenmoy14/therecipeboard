// POST /api/scan
//   { images: [{ mimeType, data(base64) }], kind?: 'card' | 'screenshot' }
//                                              → read a recipe card, screenshot or cookbook page (1–3 images)
//   { text }                                   → tidy pasted recipe text into fields
// Uses Google's Gemini API with the server's GEMINI_API_KEY (never sent to browsers).
import { json, requireUser } from './_lib/auth.js'

// "gemini-flash-latest" always points to Google's newest Flash model; set
// GEMINI_MODEL to pin a specific version instead.
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
// Used when the main model is overloaded. Lighter and usually less busy.
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL || 'gemini-flash-lite-latest'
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

const RULES = `
Rules:
- Copy the recipe as written. Do not invent, correct or "improve" anything.
- Keep amounts and units exactly as written (e.g. "1 c. sugar", "1/2 tsp").
- ingredients: one ingredient per item. If the card groups them (e.g. "Crust", "Filling"), add the group as its own item ending in a colon, like "Crust:".
- steps: one instruction per item. You may split a run-on paragraph into steps, but keep the wording.
- If a word can't be read, write [?] in its place.
- title: the name on the card, or a short plain name if there isn't one.
- source_name: only if it says whose recipe it is (e.g. "From the kitchen of Mary" → "Mary"); otherwise empty.
- description: any other notes on the card (tips, memories, "double for a crowd"); otherwise empty.
- servings, prep_min, cook_min: only if written; otherwise null. Convert hours to minutes.
- tags: up to 3 lowercase words such as "dessert" or "soup"; may be empty.`

const CARD_PROMPT = `These photos show one family recipe card, possibly front and back, possibly handwritten. Transcribe it.${RULES}`
const SCREENSHOT_PROMPT = `These images show one recipe: screenshots of a website, app or social media post, or photos of a cookbook page. Transcribe only the recipe itself. Ignore app buttons, menus, ads, comments, like counts and unrelated text. If the recipe continues across several images, combine them in order.${RULES}
- source_name: the website, account or book the recipe is from, if shown (e.g. "@grandmaskitchen" or "Joy of Cooking"); otherwise empty.`
const TEXT_PROMPT = `Turn this recipe text into fields.${RULES}\n\nRecipe text:\n`

export async function POST(request) {
  if (!process.env.GEMINI_API_KEY) {
    return json({ error: 'Card scanning isn’t set up yet (GEMINI_API_KEY is missing on the server).' }, 501)
  }
  if (!(await requireUser(request))) return json({ error: 'Sign in to scan recipes.' }, 401)

  let body
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Bad request' }, 400)
  }

  let parts
  if (Array.isArray(body.images) && body.images.length) {
    const images = body.images.slice(0, 3)
    if (!images.every((i) => typeof i.data === 'string' && /^image\/(jpeg|png|webp|heic|heif)$/.test(i.mimeType))) {
      return json({ error: 'Send JPEG, PNG or WebP photos.' }, 400)
    }
    const prompt = body.kind === 'screenshot' ? SCREENSHOT_PROMPT : CARD_PROMPT
    parts = [...images.map((i) => ({ inlineData: { mimeType: i.mimeType, data: i.data } })), { text: prompt }]
  } else if (typeof body.text === 'string' && body.text.trim()) {
    parts = [{ text: TEXT_PROMPT + body.text.slice(0, 20_000) }]
  } else {
    return json({ error: 'Send photos or text.' }, 400)
  }

  const payload = JSON.stringify({
    contents: [{ role: 'user', parts }],
    // No temperature/top_p/top_k: newer Gemini models reject those parameters.
    generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA },
  })

  // Google's newest model is sometimes overloaded (503) or briefly failing (500).
  // Retry once, then try the lighter fallback model, all within ~50 seconds.
  const attempts = [
    { model: MODEL, wait: 0 },
    { model: MODEL, wait: 1500 },
    { model: FALLBACK_MODEL, wait: 500 },
    { model: FALLBACK_MODEL, wait: 2500 },
  ]
  const started = Date.now()
  let res
  let usedModel = MODEL
  for (const attempt of attempts) {
    if (attempt.wait) await new Promise((r) => setTimeout(r, attempt.wait))
    const left = 52_000 - (Date.now() - started)
    if (left < 5_000) break
    usedModel = attempt.model
    try {
      res = await fetch(endpoint(attempt.model), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: payload,
        signal: AbortSignal.timeout(left),
      })
    } catch {
      res = undefined
      continue // timed out or network error: try the next option
    }
    if (![500, 503].includes(res.status)) break
    console.warn('Gemini busy', attempt.model, res.status)
  }
  if (!res) return json({ error: 'The reading service didn’t answer. Try again in a minute.' }, 504)

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    console.error('Gemini error', usedModel, res.status, detail.slice(0, 2000))
    if (res.status === 503 || res.status === 500) {
      return json({ error: 'Google’s reading service is very busy right now. Please try again in a few minutes.' }, 503)
    }
    let googleMessage = ''
    try { googleMessage = JSON.parse(detail)?.error?.message ?? '' } catch { /* not JSON */ }
    if (res.status === 429) return json({ error: 'Too many scans right now. Wait a minute and try again.' }, 429)
    if (res.status === 400 && /api key/i.test(googleMessage)) return json({ error: 'The Gemini API key isn’t valid. Check GEMINI_API_KEY in Vercel.' }, 502)
    if (res.status === 403) return json({ error: 'Gemini refused the request (403). Check the API key’s project and restrictions.' }, 502)
    if (res.status === 404) return json({ error: `Gemini model “${usedModel}” wasn’t found. Set GEMINI_MODEL (or GEMINI_FALLBACK_MODEL) in Vercel to a current model.` }, 502)
    // Pass Google's own message along so problems can be diagnosed.
    return json({ error: `Gemini returned an error (${res.status})${googleMessage ? `: ${googleMessage.slice(0, 300)}` : ''}` }, 502)
  }

  try {
    const data = await res.json()
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || ''
    const draft = JSON.parse(text)
    return json({
      title: String(draft.title || 'Scanned recipe').slice(0, 200),
      description: draft.description || '',
      source_name: draft.source_name || '',
      servings: Number.isInteger(draft.servings) ? draft.servings : null,
      prep_min: Number.isInteger(draft.prep_min) ? draft.prep_min : null,
      cook_min: Number.isInteger(draft.cook_min) ? draft.cook_min : null,
      ingredients: Array.isArray(draft.ingredients) ? draft.ingredients.map(String) : [],
      steps: Array.isArray(draft.steps) ? draft.steps.map(String) : [],
      tags: Array.isArray(draft.tags) ? draft.tags.map((t) => String(t).toLowerCase()).slice(0, 3) : [],
    })
  } catch (e) {
    console.error('Gemini answer not usable', e)
    return json({ error: 'Gemini answered, but not with a recipe. If the text is tiny, crop closer to the recipe and try again.' }, 502)
  }
}
