import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { listMyCookbooks, type CookbookSummary } from './cookbooks'

// The signed-in user's cookbooks, shared by the sidebar and pages that change them.
type State = {
  cookbooks: CookbookSummary[] | null
  error: string | null
  refresh: () => Promise<void>
}

const Ctx = createContext<State | null>(null)

export function CookbooksProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth()
  const [cookbooks, setCookbooks] = useState<CookbookSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const userId = user?.id

  const refresh = useCallback(async () => {
    if (!userId) {
      setCookbooks([]) // visitors have no cookbooks of their own
      return
    }
    try {
      setCookbooks(await listMyCookbooks(userId))
      setError(null)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }, [userId])

  useEffect(() => {
    refresh()
  }, [refresh])

  return <Ctx.Provider value={{ cookbooks, error, refresh }}>{children}</Ctx.Provider>
}

export function useCookbooks(): State {
  const ctx = useContext(Ctx)
  if (!ctx) throw new Error('useCookbooks must be used inside <CookbooksProvider>')
  return ctx
}
