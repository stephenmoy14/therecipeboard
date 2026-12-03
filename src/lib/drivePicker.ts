// Open a Google Doc from Drive with Google's own file picker, and read its text.
// Uses the narrow drive.file permission: the app can only read files the
// person picks, nothing else in their Drive.
import { loadGoogleScript } from '../auth/GoogleButton'

const SCOPE = 'https://www.googleapis.com/auth/drive.file'
const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
const API_KEY = import.meta.env.VITE_GOOGLE_API_KEY as string | undefined
const APP_ID = import.meta.env.VITE_GOOGLE_APP_ID as string | undefined // Google Cloud project number

export const drivePickerConfigured = !!(CLIENT_ID && API_KEY && APP_ID)

/* Minimal shapes of the Google scripts we use. */
type TokenResponse = { access_token?: string; error?: string }
type TokenClient = { requestAccessToken(o?: { prompt?: string }): void }
type PickerDoc = { id: string; name: string; mimeType: string }
type PickerResult = { action: string; docs?: PickerDoc[] }
type Builder = {
  addView(v: unknown): Builder
  setOAuthToken(t: string): Builder
  setDeveloperKey(k: string): Builder
  setAppId(id: string): Builder
  setTitle(t: string): Builder
  setCallback(cb: (r: PickerResult) => void): Builder
  build(): { setVisible(v: boolean): void }
}
type GoogleApis = {
  accounts: { oauth2: { initTokenClient(c: { client_id: string; scope: string; callback: (r: TokenResponse) => void; error_callback?: (e: { message?: string }) => void }): TokenClient } }
  picker: {
    PickerBuilder: new () => Builder
    DocsView: new (viewId: unknown) => { setMimeTypes(m: string): unknown }
    ViewId: { DOCUMENTS: unknown }
    Action: { PICKED: string; CANCEL: string }
  }
}
type Gapi = { load(name: string, cb: () => void): void }

const g = () => (window as unknown as { google: GoogleApis }).google
let pickerLoaded: Promise<void> | null = null

function loadPicker(): Promise<void> {
  pickerLoaded ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://apis.google.com/js/api.js'
    script.async = true
    script.onload = () => (window as unknown as { gapi: Gapi }).gapi.load('picker', () => resolve())
    script.onerror = () => {
      pickerLoaded = null
      reject(new Error('Could not load Google Drive. Check your connection or ad blocker.'))
    }
    document.head.appendChild(script)
  })
  return pickerLoaded
}

let cachedToken: { token: string; expires: number } | null = null

function getToken(): Promise<string> {
  if (cachedToken && cachedToken.expires > Date.now()) return Promise.resolve(cachedToken.token)
  return new Promise((resolve, reject) => {
    const client = g().accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID!,
      scope: SCOPE,
      callback: (r) => {
        if (r.error || !r.access_token) return reject(new Error('Google Drive access was not granted.'))
        cachedToken = { token: r.access_token, expires: Date.now() + 50 * 60_000 }
        resolve(r.access_token)
      },
      error_callback: (e) => reject(new Error(e.message === 'popup_closed' ? 'Cancelled.' : 'Google Drive access was not granted.')),
    })
    client.requestAccessToken({ prompt: '' })
  })
}

/** Opens the picker; resolves with the chosen Doc's name and plain text, or null if cancelled. */
export async function pickGoogleDocText(): Promise<{ name: string; text: string } | null> {
  if (!drivePickerConfigured) throw new Error('Google Drive isn’t set up (VITE_GOOGLE_API_KEY / VITE_GOOGLE_APP_ID missing).')
  await Promise.all([loadGoogleScript(), loadPicker()])
  const token = await getToken()

  const doc = await new Promise<PickerDoc | null>((resolve) => {
    const google = g()
    const view = new google.picker.DocsView(google.picker.ViewId.DOCUMENTS)
    view.setMimeTypes('application/vnd.google-apps.document')
    new google.picker.PickerBuilder()
      .addView(view)
      .setOAuthToken(token)
      .setDeveloperKey(API_KEY!)
      .setAppId(APP_ID!)
      .setTitle('Choose a recipe doc')
      .setCallback((r) => {
        if (r.action === google.picker.Action.PICKED) resolve(r.docs?.[0] ?? null)
        else if (r.action === google.picker.Action.CANCEL) resolve(null)
      })
      .build()
      .setVisible(true)
  })
  if (!doc) return null

  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(doc.id)}/export?mimeType=text/plain`,
    { headers: { authorization: `Bearer ${token}` } },
  )
  if (!res.ok) {
    if (res.status === 401) cachedToken = null
    throw new Error(`Couldn’t read that doc (${res.status}).`)
  }
  return { name: doc.name, text: (await res.text()).replace(/^﻿/, '') }
}
