import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_KEY as string | undefined

if (!url || !key) {
  throw new Error('Missing VITE_SUPABASE_URL or VITE_SUPABASE_KEY. Copy .env.example to .env.local.')
}

// Every query goes to the `recipes` schema (the poker tracker uses `public`).
export const supabase = createClient(url, key, {
  db: { schema: 'recipes' },
  auth: { flowType: 'pkce' },
})
