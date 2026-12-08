import { useEffect, useRef } from 'react'
import { supabase } from '../lib/supabase'
import { errorMessage } from '../lib/errors'

// Google Identity Services: Google's own button and One Tap. Sign-in happens
// in place with an ID token, so Google's screen shows this app's domain
// instead of the Supabase project URL, and there's no redirect.

type CredentialResponse = { credential: string }

type GoogleId = {
  initialize(config: {
    client_id: string
    callback: (response: CredentialResponse) => void
    nonce?: string
    use_fedcm_for_prompt?: boolean
    cancel_on_tap_outside?: boolean
  }): void
  renderButton(parent: HTMLElement, options: Record<string, string | number>): void
  prompt(): void
  cancel(): void
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

const SCRIPT_SRC = 'https://accounts.google.com/gsi/client'
let scriptPromise: Promise<void> | null = null

export function loadGoogleScript(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  scriptPromise ??= new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_SRC
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => {
      scriptPromise = null
      reject(new Error('Could not load Google sign-in. Check your connection or ad blocker.'))
    }
    document.head.appendChild(script)
  })
  return scriptPromise
}

// Google gets the SHA-256 hash of the nonce; Supabase gets the raw value and checks they match.
function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes))
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function GoogleButton({ onError }: { onError: (message: string) => void }) {
  const container = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined
    if (!clientId) {
      onError('Google sign-in is not configured (missing VITE_GOOGLE_CLIENT_ID).')
      return
    }

    let cancelled = false
    ;(async () => {
      await loadGoogleScript()
      if (cancelled || !container.current || !window.google) return

      const rawNonce = randomNonce()
      const hashedNonce = await sha256Hex(rawNonce)
      const googleId = window.google.accounts.id

      googleId.initialize({
        client_id: clientId,
        nonce: hashedNonce,
        use_fedcm_for_prompt: true,
        cancel_on_tap_outside: true,
        callback: async ({ credential }) => {
          const { error } = await supabase.auth.signInWithIdToken({
            provider: 'google',
            token: credential,
            nonce: rawNonce,
          })
          if (error) onError(error.message)
        },
      })

      googleId.renderButton(container.current, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        text: 'continue_with',
        shape: 'rectangular',
        logo_alignment: 'center',
        width: Math.min(container.current.offsetWidth || 324, 400),
      })

      // One Tap: offers the signed-in Google account without a click, mostly on phones.
      googleId.prompt()
    })().catch((e: unknown) => onError(errorMessage(e)))

    return () => {
      cancelled = true
      window.google?.accounts.id.cancel()
    }
  }, [onError])

  return <div ref={container} className="google-btn" />
}
