import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { db } from '../lib/supabase'
import { Link } from 'react-router-dom'
import { Avatar } from '../components/Avatar'
import { DeleteAccount } from '../components/DeleteAccount'
import { InstallApp } from '../components/InstallApp'

export function SettingsPage() {
  const { user, profile, profileError, refreshProfile } = useAuth()
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [isPublic, setIsPublic] = useState(profile?.is_public ?? false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  if (!user) return null
  if (!profile) {
    return (
      <section className="page narrow">
        <h1>Profile</h1>
        <p className="error">Couldn't load your profile{profileError ? `: ${profileError}` : '.'}</p>
        <p className="muted">
          Check that the migration has been run and that <code>recipes</code> is in the exposed
          schemas (Supabase → Project Settings → Data API).
        </p>
      </section>
    )
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    setSaving(true)
    setMessage(null)
    const { error } = await db
      .from('profiles')
      .update({ display_name: displayName.trim(), bio: bio.trim() || null, is_public: isPublic })
      .eq('user_id', user!.id)
    setSaving(false)
    if (error) {
      setMessage(error.message)
    } else {
      setMessage('Saved')
      await refreshProfile()
    }
  }

  return (
    <section className="page narrow">
      <h1>Profile</h1>
      <form onSubmit={save} className="stack">
        <div className="row">
          <Avatar name={displayName} url={profile.avatar_url} size={56} />
          <span className="muted">{user.email}</span>
        </div>

        <label className="field">
          <span>Display name</span>
          <input value={displayName} maxLength={60} onChange={(e) => setDisplayName(e.target.value)} required />
        </label>

        <label className="field">
          <span>Bio</span>
          <textarea value={bio} maxLength={500} rows={3} onChange={(e) => setBio(e.target.value)}
            placeholder="A line about you and your cooking" />
        </label>

        <label className="toggle">
          <input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} />
          <span>
            <strong>Public profile</strong>
            <span className="muted block">
              {isPublic
                ? 'Anyone can see your name, bio and public recipes on your profile page.'
                : 'Only people you share a cookbook with see your name. Everyone else sees "A home cook".'}
            </span>
          </span>
        </label>

        <div className="row">
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
          {message && <span className="muted">{message}</span>}
          <Link to={`/people/${user.id}`} className="link settings-profile-link">View your profile page</Link>
        </div>
      </form>

      <InstallApp />

      <DeleteAccount />
    </section>
  )
}
