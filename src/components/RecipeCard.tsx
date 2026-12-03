import { Link } from 'react-router-dom'
import { formatMinutes, ownerPhotos, totalMinutes } from '../lib/recipes'
import type { RecipeWithPhotos } from '../lib/types'

type Props = { recipe: RecipeWithPhotos; photoUrl?: string; byline?: string }

export function RecipeCard({ recipe, photoUrl, byline }: Props) {
  const time = formatMinutes(totalMinutes(recipe))
  return (
    <Link to={`/recipes/${recipe.id}`} className="card">
      <div className="card-photo">
        {photoUrl ? <img src={photoUrl} alt="" loading="lazy" /> : <span className="card-photo-empty" aria-hidden="true">🍽</span>}
        {recipe.visibility === 'public' && <span className="badge badge-on-photo">Public</span>}
      </div>
      <div className="card-body">
        <h3>{recipe.title}</h3>
        {byline && <p className="card-byline">by {byline}</p>}
        <div className="card-meta">
          {time && <span>{time}</span>}
          {recipe.tags.slice(0, 3).map((t) => <span key={t} className="tag">{t}</span>)}
        </div>
      </div>
    </Link>
  )
}

export function coverThumbPath(recipe: RecipeWithPhotos): string | null {
  const cover = ownerPhotos(recipe)[0]
  return cover ? (cover.thumb_path ?? cover.storage_path) : null
}
