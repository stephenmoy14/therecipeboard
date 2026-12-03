import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { getStats, myLikes, mySaves, setLiked, setSaved } from '../lib/social'
import type { Recipe } from '../lib/types'
import { toast } from './Toast'

// Like and Save on a public recipe. Optimistic: the button flips at once and
// rolls back if the server says no.
export function LikeSaveButtons({ recipe }: { recipe: Recipe }) {
  const { user } = useAuth()
  const [liked, setLikedState] = useState(false)
  const [saved, setSavedState] = useState(false)
  const [likes, setLikes] = useState(0)

  useEffect(() => {
    if (!user || recipe.visibility !== 'public') return
    Promise.all([myLikes(user.id, [recipe.id]), mySaves(user.id, [recipe.id]), getStats([recipe.id])])
      .then(([l, s, stats]) => {
        setLikedState(l.has(recipe.id))
        setSavedState(s.has(recipe.id))
        setLikes(stats[recipe.id]?.like_count ?? 0)
      })
      .catch((e: Error) => toast(e.message, 'error'))
  }, [user, recipe.id, recipe.visibility])

  if (!user || recipe.visibility !== 'public') return null
  const userId = user.id
  const isOwner = recipe.owner_id === userId

  async function toggleLike() {
    const next = !liked
    setLikedState(next)
    setLikes((n) => n + (next ? 1 : -1))
    try {
      await setLiked(userId, recipe.id, next)
    } catch (e) {
      setLikedState(!next)
      setLikes((n) => n + (next ? -1 : 1))
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  async function toggleSave() {
    const next = !saved
    setSavedState(next)
    try {
      await setSaved(userId, recipe.id, next)
      toast(next ? 'Saved — find it under Saved' : 'Removed from Saved')
    } catch (e) {
      setSavedState(!next)
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  if (isOwner) {
    return likes > 0 ? <span className="muted like-count">♥ {likes} {likes === 1 ? 'like' : 'likes'}</span> : null
  }

  return (
    <>
      <button className={`btn ${liked ? 'btn-liked' : ''}`} onClick={toggleLike} aria-pressed={liked}>
        {liked ? '♥' : '♡'} {likes > 0 ? likes : 'Like'}
      </button>
      <button className={`btn ${saved ? 'btn-saved' : ''}`} onClick={toggleSave} aria-pressed={saved}>
        {saved ? '★ Saved' : '☆ Save'}
      </button>
    </>
  )
}
