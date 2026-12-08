// Turn anything thrown into words a person can read. Supabase errors are plain
// objects with a `message` (not Error instances), so String() alone would show
// "[object Object]".
export function errorMessage(e: unknown): string {
  if (e instanceof Error) return e.message
  if (typeof e === 'string') return e
  if (e && typeof e === 'object') {
    const o = e as { message?: unknown; error_description?: unknown; details?: unknown; hint?: unknown }
    const msg = [o.message, o.error_description].find((x) => typeof x === 'string' && x)
    if (msg) return msg as string
    if (Object.keys(e).length) try { return JSON.stringify(e) } catch { /* fall through */ }
  }
  return 'Something went wrong. Please try again.'
}
