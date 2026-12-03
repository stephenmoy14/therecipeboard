// Shared helpers for the Vercel functions in /api.
// These run on Vercel's servers, never in the browser.

/** JSON response helper. */
export function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  })
}

/**
 * Only signed-in users of the app may call these functions (so the server
 * isn't an open proxy and the Gemini key can't be used by strangers).
 * Checks the Supabase access token the browser sends.
 * @returns {Promise<{ id: string } | null>}
 */
export async function requireUser(request) {
  const url = process.env.VITE_SUPABASE_URL
  const key = process.env.VITE_SUPABASE_KEY
  const token = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
  if (!url || !key || !token) return null
  const res = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, authorization: `Bearer ${token}` } })
  if (!res.ok) return null
  const user = await res.json()
  return user && user.id ? { id: user.id } : null
}
