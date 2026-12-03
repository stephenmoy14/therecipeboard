// Turn a web page's schema.org Recipe (the structured data most recipe sites
// embed for Google) into the app's draft shape. No AI involved.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…' }

export function decode(s) {
  return String(s ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z0-9]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim()
}

/** ISO 8601 duration ("PT1H15M") → minutes, or null. */
export function isoMinutes(v) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+)S)?)?$/i.exec(String(v ?? '').trim())
  if (!m) return null
  const total = (+m[1] || 0) * 1440 + (+m[2] || 0) * 60 + (+m[3] || 0) + Math.round((+m[4] || 0) / 60)
  return total > 0 ? Math.round(total) : null
}

function firstInt(v) {
  const list = Array.isArray(v) ? v : [v]
  for (const x of list) {
    const m = /\d+/.exec(String(x ?? ''))
    if (m) return parseInt(m[0], 10)
  }
  return null
}

function asArray(v) {
  return v == null ? [] : Array.isArray(v) ? v : [v]
}

function isRecipe(node) {
  return node && typeof node === 'object' && asArray(node['@type']).some((t) => String(t).toLowerCase() === 'recipe')
}

/** Depth-first search through JSON-LD (arrays, @graph, nested objects). */
function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 6) return null
  if (isRecipe(node)) return node
  for (const child of Array.isArray(node) ? node : Object.values(node)) {
    const hit = findRecipe(child, depth + 1)
    if (hit) return hit
  }
  return null
}

function flattenSteps(v, out = []) {
  for (const item of asArray(v)) {
    if (typeof item === 'string') {
      // Some sites put all steps in one string, separated by newlines or <li>.
      for (const part of item.split(/\n+|<\/li>|<br\s*\/?>/i)) {
        const t = decode(part)
        if (t) out.push(t)
      }
    } else if (item && typeof item === 'object') {
      const types = asArray(item['@type']).map((t) => String(t).toLowerCase())
      if (types.includes('howtosection')) {
        if (item.name) out.push(`${decode(item.name)}:`)
        flattenSteps(item.itemListElement, out)
      } else {
        const t = decode(item.text || item.name || '')
        if (t) out.push(t)
      }
    }
  }
  return out
}

function imageUrl(v) {
  for (const img of asArray(v)) {
    if (typeof img === 'string') return img
    if (img && typeof img === 'object' && (img.url || img.contentUrl)) return img.url || img.contentUrl
  }
  return null
}

function tagsFrom(r) {
  const raw = [
    ...asArray(r.recipeCategory),
    ...asArray(r.recipeCuisine),
    ...asArray(r.keywords).flatMap((k) => String(k).split(',')),
  ]
  const seen = new Set()
  for (const t of raw) {
    const tag = decode(t).toLowerCase()
    if (tag && tag.length <= 30) seen.add(tag)
  }
  return [...seen].slice(0, 8)
}

/** @returns {object | null} the draft, or null if the page has no Recipe data */
export function recipeFromHtml(html, pageUrl) {
  const blocks = [...html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)]
  let recipe = null
  for (const [, body] of blocks) {
    try {
      recipe = findRecipe(JSON.parse(body.trim()))
    } catch {
      continue
    }
    if (recipe) break
  }
  if (!recipe) return null

  const site = /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']+)["']/i.exec(html)?.[1]
  let host = ''
  try { host = new URL(pageUrl).hostname.replace(/^www\./, '') } catch { /* ignore */ }

  return {
    title: decode(recipe.name) || 'Imported recipe',
    description: decode(recipe.description),
    source_name: decode(site) || host,
    source_url: pageUrl,
    servings: firstInt(recipe.recipeYield),
    prep_min: isoMinutes(recipe.prepTime),
    cook_min: isoMinutes(recipe.cookTime) ?? (isoMinutes(recipe.totalTime) && !recipe.prepTime ? isoMinutes(recipe.totalTime) : null),
    ingredients: asArray(recipe.recipeIngredient).map(decode).filter(Boolean),
    steps: flattenSteps(recipe.recipeInstructions),
    tags: tagsFrom(recipe),
    image_url: imageUrl(recipe.image),
  }
}
