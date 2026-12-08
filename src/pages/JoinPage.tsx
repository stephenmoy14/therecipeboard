import { useEffect, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { SignInPage } from '../auth/SignInPage'
import { ROLE_LABEL } from '../lib/cookbooks'
import { ROLE_HELP, isMember, previewInvite, redeemInvite, type InvitePreview } from '../lib/sharing'
import { errorMessage } from '../lib/errors'

// /join/:code — reachable signed out. Shows what the invite is for, asks the
// person to sign in if needed, then joins on an explicit click.
export function JoinPage() {
  const { code = '' } = useParams()
  const { session, user, loading } = useAuth()
  const navigate = useNavigate()

  const [preview, setPreview] = useState<InvitePreview | null | undefined>(undefined)
  const [alreadyMember, setAlreadyMember] = useState(false)
  const [joining, setJoining] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    previewInvite(code)
      .then(setPreview)
      .catch((e: Error) => setError(e.message))
  }, [code])

  useEffect(() => {
    if (!user || !preview) return
    isMember(preview.cookbook_id, user.id).then(setAlreadyMember).catch(() => setAlreadyMember(false))
  }, [user, preview])

  async function join() {
    setJoining(true)
    setError(null)
    try {
      const cookbookId = await redeemInvite(code)
      navigate(`/cookbooks/${cookbookId}`, { replace: true })
    } catch (e) {
      setError(errorMessage(e))
      setJoining(false)
    }
  }

  if (loading || preview === undefined) {
    return error ? <JoinShell><p className="error">{error}</p></JoinShell> : <div className="loading">Loading…</div>
  }

  if (!preview || preview.status !== 'ok') {
    const reason = !preview
      ? "This invite link doesn't exist or was turned off."
      : preview.status === 'expired'
        ? 'This invite link has expired.'
        : 'This invite link has already been used the maximum number of times.'
    return (
      <JoinShell>
        <h1>Invite not valid</h1>
        <p className="muted">{reason} Ask the person who sent it for a new one.</p>
        <Link to="/" className="btn">Go to The Recipe Board</Link>
      </JoinShell>
    )
  }

  const title = (
    <h1 className="join-title">
      <span className="muted join-kicker">{preview.invited_by} invited you to</span>
      {preview.cookbook_name}
    </h1>
  )
  const roleLine = (
    <p className="muted">
      You'll join as a <strong>{ROLE_LABEL[preview.role].toLowerCase()}</strong>: {ROLE_HELP[preview.role].toLowerCase()}.
    </p>
  )

  if (!session) {
    return <SignInPage heading={title} subheading={<>{roleLine}<p className="muted">Sign in to accept.</p></>} />
  }

  return (
    <JoinShell>
      {title}
      {roleLine}
      {alreadyMember ? (
        <Link to={`/cookbooks/${preview.cookbook_id}`} className="btn btn-primary">You're already a member — open it</Link>
      ) : (
        <button className="btn btn-primary" onClick={join} disabled={joining}>
          {joining ? 'Joining…' : `Join ${preview.cookbook_name}`}
        </button>
      )}
      {error && <p className="error">{error}</p>}
      <p className="muted hint">Signed in as {user?.email}</p>
    </JoinShell>
  )
}

function JoinShell({ children }: { children: ReactNode }) {
  return (
    <main className="signin">
      <div className="signin-card">{children}</div>
    </main>
  )
}
