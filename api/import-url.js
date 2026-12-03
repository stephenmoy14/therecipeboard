// POST /api/import-url  { url }  →  a recipe draft read from the page's
// schema.org Recipe data, plus its main photo (as a data URL) when small enough.
// Pages without that data: the page text goes to Gemini (if configured).
// Sites that refuse the request are respected: we suggest Paste or a screenshot.
import { json, requireUser } from './_lib/auth.js'
import { RULES, geminiConfigured, geminiRecipe } from './_lib/gemini.js'
import { decode, recipeFromHtml } from './_lib/recipe-jsonld.js'

const MAX_PAGE_BYTES = 3 * 1024 * 1024
const MAX_IMAGE_BYTES = 3 * 1024 * 1024 // Vercel responses are capped at ~4.5 MB
const UA = 'Mozilla/5.0 (compatible; TheRecipeBoard/1.0; +https://therecipeboard.vercel.app)'

class SiteError extends Error {
  constructor(status) {
    super(`The site answered ${status}`)
    this.status = status
  }
}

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
  if (!res.ok) throw new SiteError(res.status)
  if (!isPublicHttpUrl(res.url)) throw new Error('That link redirects somewhere we can’t read')
  const len = Number(res.headers.get('content-length') || 0)
  if (len > maxBytes) throw new Error('Too large')
  const buf = new Uint8Array(await res.arrayBuffer())
  if (buf.byteLength > maxBytes) throw new Error('Too large')
  return { buf, type: res.headers.get('content-type') || '' }
}

const PAGE_PROMPT = `Below is the text of a web page. Find the recipe on it and return it. Ignore navigation, ads, comments, related recipes and the author's life story. If there is no recipe, return an empty title with empty ingredients and steps.${RULES}
- source_name: the website's name; otherwise empty.`

// Readable text of a page: main content only, block elements on their own lines.
function pageText(html) {
  let body = html
    .replace(/<(script|style|noscript|svg|template|iframe|nav|header|footer|aside|form)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
  const main = /<(article|main)\b[\s\S]*?<\/\1>/i.exec(body)
  if (main && main[0].length > 1000) body = main[0]
  const lines = body
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|li|h[1-6])\b[^>]*>/gi, '\n')
    .split('\n')
    .map((l) => decode(l))
    .filter((l) => l.length > 1)
  return lines.join('\n').slice(0, 15_000)
}

function siteName(html, url) {
  const og = /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1]
  try { return decode(og) || new URL(url).hostname.replace(/^www\./, '') } catch { return decode(og) }
}

function ogImage(html) {
  return /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1] ?? null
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

  const started = Date.now()
  let html
  try {
    const page = await fetchLimited(url, MAX_PAGE_BYTES, 'text/html,application/xhtml+xml')
    html = new TextDecoder().decode(page.buf)
  } catch (e) {
    const status = e instanceof SiteError ? e.status : 0
    if (status === 401 || status === 403 || status === 429) {
      return json({ error: 'That site doesn’t allow imports. Copy the recipe text and use “Paste”, or take screenshots and use “Photo or screenshot”.' }, 502)
    }
    if (status === 404 || status === 410) return json({ error: 'That page doesn’t exist (404). Check the link.' }, 502)
    return json({ error: `Couldn’t open that page (${e instanceof Error ? e.message : 'error'}). Try Paste or a screenshot instead.` }, 502)
  }

  let draft = recipeFromHtml(html, url)
  if (!draft && geminiConfigured()) {
    // No structured recipe data: let Gemini find the recipe in the page text.
    const text = pageText(html)
    if (text.length > 200) {
      const result = await geminiRecipe(
        [{ text: `${PAGE_PROMPT}\n\nPage: ${url}\n\n${text}` }],
        52_000 - (Date.now() - started),
      )
      if (result.response) return result.response
      if (result.draft.ingredients.length || result.draft.steps.length) {
        draft = { ...result.draft, source_name: result.draft.source_name || siteName(html, url), source_url: url, image_url: ogImage(html) }
      }
    }
  }
  if (!draft) {
    return json({ error: 'No recipe found on that page. Try copying the recipe text and using “Paste”, or a screenshot.' }, 422)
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
