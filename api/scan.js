// POST /api/scan
//   { images: [{ mimeType, data(base64) }], kind?: 'card' | 'screenshot' }
//                                              → read a recipe card, screenshot or cookbook page (1–3 images)
//   { text }                                   → tidy pasted recipe text into fields
// Uses Google's Gemini API with the server's GEMINI_API_KEY (never sent to browsers).
import { json, requireUser } from './_lib/auth.js'

// "gemini-flash-latest" always points to Google's newest Flash model; set
// GEMINI_MODEL to pin a specific version instead.
const MODEL = process.env.GEMINI_MODEL || 'gemini-flash-latest'
const ENDPOINT = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`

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

  let res
  try {
    res = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts }],
        // No temperature/top_p/top_k: newer Gemini models reject those parameters.
        generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA },
      }),
      signal: AbortSignal.timeout(55_000),
    })
  } catch {
    return json({ error: 'The reading service didn’t answer. Try again.' }, 504)
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    console.error('Gemini error', res.status, detail.slice(0, 500))
    const busy = res.status === 429
    return json({ error: busy ? 'Too many scans right now. Wait a minute and try again.' : 'Couldn’t read that. Try a clearer photo.' }, busy ? 429 : 502)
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
  } catch {
    return json({ error: 'Couldn’t make sense of that card. Try a clearer photo, or type it in.' }, 502)
  }
}
