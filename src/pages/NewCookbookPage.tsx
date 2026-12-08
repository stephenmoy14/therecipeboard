import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { createCookbook } from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import { errorMessage } from '../lib/errors'

export function NewCookbookPage() {
  const { user } = useAuth()
  const { refresh } = useCookbooks()
  const navigate = useNavigate()
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!user || !name.trim()) return
    setSaving(true)
    setError(null)
    try {
      const id = await createCookbook(user.id, name.trim(), description.trim() || null)
      await refresh()
      navigate(`/cookbooks/${id}`)
    } catch (e) {
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  return (
    <section className="page narrow">
      <h1>New cookbook</h1>
      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required autoFocus
            placeholder="Family favorites" />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="What's in it, who it's for" />
        </label>
        <p className="muted hint">It starts private. You can share it with family once sharing is set up.</p>
        {error && <p className="error">{error}</p>}
        <div className="row">
          <button className="btn btn-primary" disabled={saving}>{saving ? 'Creating…' : 'Create cookbook'}</button>
          <Link to="/cookbooks" className="btn">Cancel</Link>
        </div>
      </form>
    </section>
  )
}
