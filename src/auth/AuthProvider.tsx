import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { supabase } from '../lib/supabase'
import type { Profile } from '../lib/types'

type AuthState = {
  session: Session | null
  user: User | null
  profile: Profile | null
  loading: boolean
  refreshProfile: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthState | null>(null)

// Accounts are shared with the poker tracker, so a signed-in user may not have a
// recipes profile yet. Create one on first visit, seeded from their Google name.
async function ensureProfile(user: User): Promise<Profile | null> {
  const meta = user.user_metadata ?? {}
  const fallbackName =
    (meta.full_name as string | undefined) ??
    (meta.name as string | undefined) ??
    user.email?.split('@')[0] ??
    ''

  const { error: insertError } = await supabase
    .from('profiles')
    .upsert(
      {
        user_id: user.id,
        display_name: fallbackName.slice(0, 60),
        avatar_url: (meta.avatar_url as string | undefined) ?? null,
      },
      { onConflict: 'user_id', ignoreDuplicates: true },
    )
  if (insertError) console.error('Could not create profile', insertError)

  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', user.id)
    .single()
  if (error) {
    console.error('Could not load profile', error)
    return null
  }
  return data as Profile
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      if (!data.session) setLoading(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next)
      if (!next) {
        setProfile(null)
        setLoading(false)
      }
    })
    return () => sub.subscription.unsubscribe()
  }, [])

  const userId = session?.user.id
  useEffect(() => {
    if (!session) return
    let cancelled = false
    ensureProfile(session.user).then((p) => {
      if (cancelled) return
      setProfile(p)
      setLoading(false)
    })
    return () => {
      cancelled = true
    }
    // Only re-run when the signed-in user changes, not on token refresh.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId])

  const value: AuthState = {
    session,
    user: session?.user ?? null,
    profile,
    loading,
    refreshProfile: async () => {
      if (session) setProfile(await ensureProfile(session.user))
    },
    signOut: async () => {
      await supabase.auth.signOut()
    },
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>')
  return ctx
}
