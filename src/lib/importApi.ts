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

// Phone photos are big; shrink before sending (the server limit is ~4.5 MB).
async function photoForScan(file: File): Promise<{ mimeType: string; data: string }> {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  const scale = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * scale)
  canvas.height = Math.round(bitmap.height * scale)
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const dataUrl = canvas.toDataURL('image/jpeg', 0.85)
  return { mimeType: 'image/jpeg', data: dataUrl.split(',')[1] }
}

export type ScanKind = 'card' | 'screenshot'

export async function scanImages(files: File[], kind: ScanKind): Promise<RecipeDraft> {
  const images = await Promise.all(files.slice(0, 3).map(photoForScan))
  return callApi<RecipeDraft>('/api/scan', { images, kind })
}

export async function tidyText(text: string): Promise<RecipeDraft> {
  return callApi<RecipeDraft>('/api/scan', { text })
}
