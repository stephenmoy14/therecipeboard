import { Link } from 'react-router-dom'
import { formatMinutes, ownerPhotos, totalMinutes } from '../lib/recipes'
import type { RecipeWithPhotos } from '../lib/types'
import { DIET_LABEL, DIET_SHORT } from '../lib/diet'
import type { DragEvent } from 'react'
import { Icon } from './Icon'

export const RECIPE_DRAG_TYPE = 'application/x-recipe'
export type DraggedRecipe = { id: string; title: string; owner_id: string; visibility: string }

type Props = {
  recipe: RecipeWithPhotos
  photoUrl?: string
  byline?: string
  fromCookbook?: string
  likes?: number
  hidePublicBadge?: boolean
}

export function RecipeCard({ recipe, photoUrl, byline, fromCookbook, likes, hidePublicBadge }: Props) {
  const time = formatMinutes(totalMinutes(recipe))
  return (
    <Link
      to={fromCookbook ? `/recipes/${recipe.id}?cookbook=${fromCookbook}` : `/recipes/${recipe.id}`}
      className="card"
      draggable
      onDragStart={(e: DragEvent) => {
        // Dropped on a cookbook in the sidebar → added to it (see Layout).
        e.dataTransfer.setData(RECIPE_DRAG_TYPE, JSON.stringify({
          id: recipe.id, title: recipe.title, owner_id: recipe.owner_id, visibility: recipe.visibility,
        }))
        e.dataTransfer.effectAllowed = 'copy'
      }}
    >
      <div className="card-photo">
        {photoUrl ? <img src={photoUrl} alt="" loading="lazy" /> : <span className="card-photo-empty" aria-hidden="true"><Icon name="utensils" size={34} /></span>}
        {recipe.visibility === 'public' && !hidePublicBadge && <span className="badge badge-on-photo">Public</span>}
      </div>
      <div className="card-body">
        <h3>{recipe.title}</h3>
        {byline && <p className="card-byline">by {byline}</p>}
        <div className="card-meta">
          {!!likes && <span className="card-likes"><Icon name="heart" size={13} /> {likes}</span>}
          {time && <span>{time}</span>}
          {(recipe.diet ?? []).map((d) => (
            <span key={d} className="diet-badge diet-badge-small" title={DIET_LABEL[d]}>{DIET_SHORT[d] ?? d}</span>
          ))}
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
