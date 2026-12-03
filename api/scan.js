// POST /api/scan
//   { images: [{ mimeType, data(base64) }], kind?: 'card' | 'screenshot' }
//                       → read a recipe card, screenshot or cookbook page (1–3 images)
//   { text }            → tidy pasted recipe text into fields
// Uses Google's Gemini API with the server's GEMINI_API_KEY (never sent to browsers).
import { json, requireUser } from './_lib/auth.js'
import { RULES, geminiConfigured, geminiRecipe } from './_lib/gemini.js'

const CARD_PROMPT = `These photos show one family recipe card, possibly front and back, possibly handwritten. Transcribe it.${RULES}`
const SCREENSHOT_PROMPT = `These images show one recipe: screenshots of a website, app or social media post, or photos of a cookbook page. Transcribe only the recipe itself. Ignore app buttons, menus, ads, comments, like counts and unrelated text. If the recipe continues across several images, combine them in order.${RULES}
- source_name: the website, account or book the recipe is from, if shown (e.g. "@grandmaskitchen" or "Joy of Cooking"); otherwise empty.`
const TEXT_PROMPT = `Turn this recipe text into fields.${RULES}\n\nRecipe text:\n`

export async function POST(request) {
  if (!geminiConfigured()) {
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

  const result = await geminiRecipe(parts)
  return result.response ?? json(result.draft)
}
