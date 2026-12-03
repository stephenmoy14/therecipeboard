import { db } from './supabase'
import { getProfileCards } from './recipes'
import type { ProfileCard } from './types'

export type Comment = {
  id: string
  recipe_id: string
  cookbook_id: string | null
  author_id: string
  body: string
  created_at: string
  updated_at: string
}

// A discussion about a recipe. Cookbook threads are for that cookbook's members
// (or everyone, if the cookbook is public); the public thread (cookbookId null)
// exists only on public recipes.
export type Thread = { cookbookId: string | null; label: string; isPublic: boolean }

export async function listComments(recipeId: string, cookbookId: string | null) {
  let q = db.from('comments').select('*').eq('recipe_id', recipeId)
  q = cookbookId ? q.eq('cookbook_id', cookbookId) : q.is('cookbook_id', null)
  const { data, error } = await q.order('created_at', { ascending: true })
  if (error) throw error
  const comments = (data ?? []) as Comment[]
  const authors: Record<string, ProfileCard> = await getProfileCards(comments.map((c) => c.author_id))
  return { comments, authors }
}

export async function addComment(recipeId: string, cookbookId: string | null, authorId: string, body: string) {
  const { error } = await db
    .from('comments')
    .insert({ recipe_id: recipeId, cookbook_id: cookbookId, author_id: authorId, body })
  if (error) {
    if (error.code === '42501') throw new Error("You can't comment here.")
    throw error
  }
}

export async function editComment(id: string, body: string) {
  const { data, error } = await db.from('comments').update({ body }).eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't edit this comment.")
}

export async function deleteComment(id: string) {
  const { data, error } = await db.from('comments').delete().eq('id', id).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't delete this comment.")
}

// Public cookbooks that contain this recipe (you may not be a member of them).
export async function cookbookNames(ids: string[]): Promise<Record<string, { name: string; is_public: boolean }>> {
  if (!ids.length) return {}
  const { data, error } = await db.from('cookbooks').select('id, name, is_public').in('id', ids)
  if (error) throw error
  return Object.fromEntries(
    ((data ?? []) as { id: string; name: string; is_public: boolean }[]).map((c) => [c.id, { name: c.name, is_public: c.is_public }]),
  )
}

export function timeAgo(iso: string): string {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000)
  if (seconds < 60) return 'just now'
  const minutes = Math.round(seconds / 60)
  if (minutes < 60) return `${minutes} min ago`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `${hours} hr ago`
  const days = Math.round(hours / 24)
  if (days < 7) return `${days} ${days === 1 ? 'day' : 'days'} ago`
  return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: days > 300 ? 'numeric' : undefined })
}
