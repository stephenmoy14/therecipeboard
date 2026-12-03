// Find cooking times in step text ("bake 25-30 minutes", "simmer for 1 hour")
// so cook mode can offer a timer. Ranges use the lower number — check early.

export type FoundDuration = { label: string; seconds: number }

const UNIT_SECONDS: Record<string, number> = { h: 3600, m: 60, s: 1 }
const WORDS: Record<string, number> = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, half: 0.5 }

const PATTERN =
  /\b(\d+(?:\.\d+)?|a|an|one|two|three|four|five|ten|fifteen|twenty|thirty|half an?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?\s*(hours?|hrs?|h|minutes?|mins?|m|seconds?|secs?|s)\b/gi

function unitKey(unit: string): 'h' | 'm' | 's' {
  const u = unit.toLowerCase()
  if (u.startsWith('h')) return 'h'
  if (u.startsWith('s')) return 's'
  return 'm'
}

export function findDurations(text: string): FoundDuration[] {
  const found: FoundDuration[] = []
  for (const m of text.matchAll(PATTERN)) {
    const [whole, amountRaw, , unitRaw] = m
    // Single-letter units only when stuck to a number ("10m"), so "2 m of rope" isn't a timer.
    if (unitRaw.length === 1 && !new RegExp(`\\d${unitRaw}$`, 'i').test(whole)) continue
    const amountWord = amountRaw.toLowerCase().replace(/\s+an?$/, '')
    const amount = /\d/.test(amountRaw) ? parseFloat(amountRaw) : (WORDS[amountWord] ?? NaN)
    if (!Number.isFinite(amount) || amount <= 0) continue
    const seconds = Math.round(amount * UNIT_SECONDS[unitKey(unitRaw)])
    if (seconds < 10 || seconds > 24 * 3600) continue
    found.push({ label: whole.trim(), seconds })
  }
  return found
}

export function formatClock(totalSeconds: number): string {
  const s = Math.max(0, Math.round(totalSeconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  const mm = h ? String(m).padStart(2, '0') : String(m)
  return `${h ? `${h}:` : ''}${mm}:${String(sec).padStart(2, '0')}`
}
