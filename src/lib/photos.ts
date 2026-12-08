import { supabase } from './supabase'

export const BUCKET = 'recipe-photos'
const FULL_SIZE = 1200
const THUMB_SIZE = 400

type Encoded = { blob: Blob; ext: 'webp' | 'jpg' }

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality))
}

// Downscale so the longest side is at most `maxSize`, honoring phone photo rotation.
// WebP where the browser can encode it, JPEG otherwise (older Safari).
async function resize(bitmap: ImageBitmap, maxSize: number, quality: number): Promise<Encoded> {
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not process the photo in this browser.')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)

  const webp = await canvasToBlob(canvas, 'image/webp', quality)
  if (webp && webp.type === 'image/webp') return { blob: webp, ext: 'webp' }
  const jpeg = await canvasToBlob(canvas, 'image/jpeg', quality)
  if (!jpeg) throw new Error('Could not process the photo in this browser.')
  return { blob: jpeg, ext: 'jpg' }
}

export type UploadedPhoto = { storage_path: string; thumb_path: string }

// Uploads a full-size copy and a grid thumbnail under <recipe_id>/ (owner's
// gallery) or <recipe_id>/made/<user_id>/ ("I made this").
export async function uploadRecipePhoto(recipeId: string, file: File, madeBy?: string): Promise<UploadedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  try {
    const full = await resize(bitmap, FULL_SIZE, 0.82)
    const thumb = await resize(bitmap, THUMB_SIZE, 0.75)
    const id = crypto.randomUUID()
    const folder = madeBy ? `${recipeId}/made/${madeBy}` : recipeId
    const storage_path = `${folder}/${id}.${full.ext}`
    const thumb_path = `${folder}/${id}-thumb.${thumb.ext}`

    const bucket = supabase.storage.from(BUCKET)
    const up1 = await bucket.upload(storage_path, full.blob, { contentType: full.blob.type, cacheControl: '31536000' })
    if (up1.error) throw up1.error
    const up2 = await bucket.upload(thumb_path, thumb.blob, { contentType: thumb.blob.type, cacheControl: '31536000' })
    if (up2.error) {
      await bucket.remove([storage_path])
      throw up2.error
    }
    return { storage_path, thumb_path }
  } finally {
    bitmap.close()
  }
}

export async function removePhotoFiles(paths: (string | null | undefined)[]): Promise<void> {
  const clean = paths.filter((p): p is string => !!p)
  if (!clean.length) return
  const { error } = await supabase.storage.from(BUCKET).remove(clean)
  if (error) console.error('Could not delete photo files', error)
}

// The bucket is private, so photos are shown through short-lived signed URLs.
const cache = new Map<string, { url: string; expires: number }>()
const TTL_SECONDS = 60 * 60

export async function signedUrls(paths: string[]): Promise<Record<string, string>> {
  const now = Date.now()
  const result: Record<string, string> = {}
  const missing: string[] = []
  for (const p of new Set(paths)) {
    const hit = cache.get(p)
    if (hit && hit.expires > now + 60_000) result[p] = hit.url
    else missing.push(p)
  }
  if (missing.length) {
    let data: { path: string | null; signedUrl: string | null }[] | null = null
    try {
      const res = await supabase.storage.from(BUCKET).createSignedUrls(missing, TTL_SECONDS)
      if (res.error) console.error('Could not sign photo URLs', res.error)
      data = res.data
    } catch (e) {
      console.warn('Offline? Using saved photo links', e)
    }
    for (const row of data ?? []) {
      if (row.signedUrl && row.path) {
        result[row.path] = row.signedUrl
        cache.set(row.path, { url: row.signedUrl, expires: now + TTL_SECONDS * 1000 })
      }
    }
    rememberLinks(result)
    // Offline: an expired link still finds the photo the app saved (by path).
    const saved = savedLinks()
    for (const p of missing) if (!result[p] && saved[p]) result[p] = saved[p]
  }
  return result
}

// Last signed link per photo path, kept on the device so saved photos still
// show offline. Capped so it doesn't grow forever.
const LINKS_KEY = 'signed-urls'
function savedLinks(): Record<string, string> {
  try { return JSON.parse(localStorage.getItem(LINKS_KEY) ?? '{}') } catch { return {} }
}
function rememberLinks(fresh: Record<string, string>) {
  if (!Object.keys(fresh).length) return
  try {
    const merged = { ...savedLinks(), ...fresh }
    const keys = Object.keys(merged)
    const trimmed = Object.fromEntries(keys.slice(Math.max(0, keys.length - 400)).map((k) => [k, merged[k]]))
    localStorage.setItem(LINKS_KEY, JSON.stringify(trimmed))
  } catch { /* storage full or unavailable */ }
}
