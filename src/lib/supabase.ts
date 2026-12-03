import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_KEY. Copy .env.example to .env.local.')
}

// Auth and storage go through `supabase`; table queries go through `db`,
// which targets the `recipes` schema (the poker tracker uses `public`).
export const supabase = createClient(url, key, {
  auth: { flowType: 'pkce' },
})
export const db = supabase.schema('recipes')
