import { useState, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { GoogleButton } from './GoogleButton'

export function SignInPage({ heading, subheading }: { heading?: ReactNode; subheading?: ReactNode } = {}) {
  const [email, setEmail] = useState('')
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState<string | null>(null)

  async function sendMagicLink(e: FormEvent) {
    e.preventDefault()
    setError(null)
    setStatus('sending')
    const { error } = await supabase.auth.signInWithOtp({
      email,
      // Come back to the page they were on (e.g. an invite link).
      options: { emailRedirectTo: window.location.href },
    })
    if (error) {
      setError(error.message)
      setStatus('idle')
    } else {
      setStatus('sent')
    }
  }

  return (
    <main className="signin">
      <div className="signin-card">
        {heading ?? <h1>The Recipe Board</h1>}
        {subheading ?? (
          <p className="muted">
            Save your family's recipes, organize them into cookbooks, and share them with the people
            you choose.
          </p>
        )}

        <GoogleButton onError={setError} />

        <div className="divider"><span>or</span></div>

        {status === 'sent' ? (
          <p className="notice">Check <strong>{email}</strong> for a sign-in link.</p>
        ) : (
          <form onSubmit={sendMagicLink} className="stack">
            <label className="field">
              <span>Email</span>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
              />
            </label>
            <button className="btn btn-primary" disabled={status === 'sending'}>
              {status === 'sending' ? 'Sending…' : 'Email me a sign-in link'}
            </button>
          </form>
        )}

        {error && <p className="error">{error}</p>}
      </div>
      <footer className="signin-footer">
        <Link to="/privacy">Privacy</Link>
        <span aria-hidden="true">·</span>
        <Link to="/terms">Terms</Link>
      </footer>
    </main>
  )
}
