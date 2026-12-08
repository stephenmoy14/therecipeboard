import { Link } from 'react-router-dom'
import { ROLE_LABEL, type Cookbook, type Role } from '../lib/cookbooks'
import { Icon } from './Icon'

type CardCookbook = Cookbook & { recipe_count: number; role?: Role }

export function CookbookCard({ cookbook, coverUrl, byline }: { cookbook: CardCookbook; coverUrl?: string; byline?: string }) {
  return (
    <Link to={`/cookbooks/${cookbook.id}`} className="card cookbook-card">
      <div className="card-photo">
        {coverUrl ? <img src={coverUrl} alt="" loading="lazy" /> : <span className="card-photo-empty" aria-hidden="true"><Icon name="book" size={34} /></span>}
        {cookbook.is_public && <span className="badge badge-on-photo">Public</span>}
      </div>
      <div className="card-body">
        <h3>{cookbook.name}</h3>
        {byline && <p className="card-byline">by {byline}</p>}
        <div className="card-meta">
          <span>{cookbook.recipe_count} {cookbook.recipe_count === 1 ? 'recipe' : 'recipes'}</span>
          {cookbook.role && cookbook.role !== 'owner' && <span className="tag">{ROLE_LABEL[cookbook.role]}</span>}
        </div>
      </div>
    </Link>
  )
}
