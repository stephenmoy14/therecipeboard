// POST /api/import-url  { url }  →  a recipe draft read from the page's
// schema.org Recipe data, plus its main photo (as a data URL) when small enough.
import { json, requireUser } from './_lib/auth.js'
import { recipeFromHtml } from './_lib/recipe-jsonld.js'

const MAX_PAGE_BYTES = 3 * 1024 * 1024
const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // Vercel responses are capped at ~4.5 MB
const UA = 'Mozilla/5.0 (compatible; TheRecipeBoard/1.0; +https://therecipeboard.vercel.app)'

// Don't let the server be pointed at private or internal addresses.
function isPublicHttpUrl(raw) {
  let u
  try { u = new URL(raw) } catch { return false }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return false
  const h = u.hostname.toLowerCase()
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || h.endsWith('.localhost')) return false
  if (/^\[?[0-9a-f:]+\]?$/i.test(h) && h.includes(':')) return false // IPv6 literals
  const ip = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(h)
  if (ip) {
    const [a, b] = [+ip[1], +ip[2]]
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224) return false
  }
  return true
}

async function fetchLimited(url, maxBytes, accept) {
  const res = await fetch(url, {
    headers: { 'user-agent': UA, accept },
    redirect: 'follow',
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`The site answered ${res.status}`)
  if (!isPublicHttpUrl(res.url)) throw new Error('That link redirects somewhere we can’t read')
  const len = Number(res.headers.get('content-length') || 0)
  if (len > maxBytes) throw new Error('Too large')
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > maxBytes) throw new Error('Too large')
  return { buf, type: res.headers.get('content-type') || '' }
}

export async function POST(request) {
  if (!(await requireUser(request))) return json({ error: 'Sign in to import recipes.' }, 401)

  let url
  try {
    url = String((await request.json()).url || '').trim()
  } catch {
    return json({ error: 'Send { "url": "…" }' }, 400)
  }
  if (!isPublicHttpUrl(url)) return json({ error: 'That doesn’t look like a web address.' }, 400)

  let html
  try {
    const page = await fetchLimited(url, MAX_PAGE_BYTES, 'text/html,application/xhtml+xml')
    html = new TextDecoder().decode(page.buf)
  } catch (e) {
    return json({ error: `Couldn’t open that page (${e instanceof Error ? e.message : 'error'}).` }, 502)
  }

  const draft = recipeFromHtml(html, url)
  if (!draft) {
    return json({ error: 'No recipe found on that page. Try copying the recipe text and using “Paste” instead.' }, 422)
  }

  // Bring the main photo along (browsers can't read other sites' images directly).
  let image = null
  if (draft.image_url) {
    try {
      const abs = new URL(draft.image_url, url).toString()
      if (isPublicHttpUrl(abs)) {
        const img = await fetchLimited(abs, MAX_IMAGE_BYTES, 'image/*')
        if (img.type.startsWith('image/')) image = `data:${img.type.split(';')[0]};base64,${Buffer.from(img.buf).toString('base64')}`
      }
    } catch {
      // No photo is fine.
    }
  }

  return json({ ...draft, image })
}
