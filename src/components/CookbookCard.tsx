import { Link } from 'react-router-dom'
import { ROLE_LABEL, type CookbookSummary } from '../lib/cookbooks'

export function CookbookCard({ cookbook, coverUrl }: { cookbook: CookbookSummary; coverUrl?: string }) {
  return (
    <Link to={`/cookbooks/${cookbook.id}`} className="card cookbook-card">
      <div className="card-photo">
        {coverUrl ? <img src={coverUrl} alt="" loading="lazy" /> : <span className="card-photo-empty" aria-hidden="true">📖</span>}
        {cookbook.is_public && <span className="badge badge-on-photo">Public</span>}
      </div>
      <div className="card-body">
        <h3>{cookbook.name}</h3>
        <div className="card-meta">
          <span>{cookbook.recipe_count} {cookbook.recipe_count === 1 ? 'recipe' : 'recipes'}</span>
          {cookbook.role !== 'owner' && <span className="tag">{ROLE_LABEL[cookbook.role]}</span>}
        </div>
      </div>
    </Link>
  )
}
