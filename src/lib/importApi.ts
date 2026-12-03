import { supabase } from './supabase'
import type { RecipeDraft } from './importText'

// Calls our Vercel functions in /api with the signed-in user's token.
async function callApi<T>(path: string, body: unknown): Promise<T> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  let res: Response
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
  } catch {
    throw new Error('Couldn’t reach the server. Check your connection.')
  }
  const payload = await res.json().catch(() => null)
  if (!res.ok) {
    if (res.status === 404) throw new Error('This feature needs the server functions (run with `vercel dev` locally).')
    throw new Error(payload?.error ?? `Something went wrong (${res.status}).`)
  }
  return payload as T
}

type ServerDraft = Omit<RecipeDraft, 'images'> & { image?: string | null }

async function dataUrlToFile(dataUrl: string, name: string): Promise<File> {
  const blob = await (await fetch(dataUrl)).blob()
  return new File([blob], name, { type: blob.type })
}

export async function importFromUrl(url: string): Promise<RecipeDraft> {
  const { image, ...draft } = await callApi<ServerDraft>('/api/import-url', { url })
  return { ...draft, images: image ? [await dataUrlToFile(image, 'imported.jpg')] : [], imagesFromWebsite: true }
}

// Keep enough detail for small print, but stay under Vercel's ~4.5 MB request
// limit: all images together get ~3.6 MB of base64.
const TOTAL_BUDGET = 3_600_000

async function encodeForScan(file: File, longSide: number, quality: number): Promise<{ mimeType: string; data: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  // Tall screenshots: limit by width rather than height, so the text stays readable.
  const tall = bitmap.height / bitmap.width > 1.6
  const scale = Math.min(1, tall ? Math.min(1400 / bitmap.width, 4000 / bitmap.height) : longSide / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return { mimeType: 'image/jpeg', data: canvas.toDataURL('image/jpeg', quality).split(',')[1] }
}

async function imagesForScan(files: File[]) {
  // Start sharp; step down only if the batch is too big to send.
  for (const [longSide, quality] of [[2400, 0.9], [2000, 0.85], [1600, 0.8], [1280, 0.75]] as const) {
    const images = await Promise.all(files.map((f) => encodeForScan(f, longSide, quality)))
    if (images.reduce((n, i) => n + i.data.length, 0) <= TOTAL_BUDGET) return images
  }
  throw new Error('Those images are too large to send. Try fewer, or crop them.')
}

export type ScanKind = 'card' | 'screenshot'

export async function scanImages(files: File[], kind: ScanKind): Promise<RecipeDraft> {
  const images = await imagesForScan(files.slice(0, 3))
  return callApi<RecipeDraft>('/api/scan', { images, kind })
}

export async function tidyText(text: string): Promise<RecipeDraft> {
  return callApi<RecipeDraft>('/api/scan', { text })
}
