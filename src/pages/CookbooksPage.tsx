import { Link } from 'react-router-dom'
import { CookbookCard } from '../components/CookbookCard'
import { Icon } from '../components/Icon'
import { useCookbooks } from '../lib/CookbooksProvider'
import { useSignedUrls } from '../lib/useSignedUrls'

export function CookbooksPage() {
  const { cookbooks, error } = useCookbooks()
  const mine = (cookbooks ?? []).filter((c) => c.role === 'owner')
  const urls = useSignedUrls(mine.map((c) => c.cover_thumb))

  return (
    <section className="page">
      <div className="page-header">
        <h1>My Cookbooks</h1>
        <Link to="/cookbooks/new" className="btn btn-primary"><Icon name="bookPlus" /><span>New cookbook</span></Link>
      </div>

      {error && <p className="error">{error}</p>}
      {!cookbooks && !error && <p className="muted">Loading…</p>}

      {cookbooks && mine.length === 0 && (
        <div className="empty">
          <h2>No cookbooks yet</h2>
          <p className="muted">
            A cookbook is a collection, like “Family”, “Holidays” or “Weeknight dinners”.
            A recipe can be in as many as you like.
          </p>
          <Link to="/cookbooks/new" className="btn btn-primary">Create a cookbook</Link>
        </div>
      )}

      {mine.length > 0 && (
        <div className="grid">
          {mine.map((c) => (
            <CookbookCard key={c.id} cookbook={c} coverUrl={c.cover_thumb ? urls[c.cover_thumb] : undefined} />
          ))}
        </div>
      )}
    </section>
  )
}
