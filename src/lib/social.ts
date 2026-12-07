import { db } from './supabase'
import { ownerPhotos } from './recipes'
import type { Cookbook } from './cookbooks'
import type { RecipePhoto, RecipeWithPhotos } from './types'

export type Stats = { like_count: number; save_count: number }

export const EXPLORE_PAGE_SIZE = 36

// Explore search runs in the database (recipes.search_public_recipes), one page at a time.
export async function searchPublicRecipes(opts: {
  query: string
  tags: string[]
  diet?: string[]
  sort: 'new' | 'liked'
  offset: number
}): Promise<RecipeWithPhotos[]> {
  const { data, error } = await db
    .rpc('search_public_recipes', {
      p_query: opts.query,
      p_tags: opts.tags,
      p_sort: opts.sort,
      p_limit: EXPLORE_PAGE_SIZE,
      p_offset: opts.offset,
      p_diet: opts.diet ?? [],
    })
    .select('*, recipe_photos(*)')
  if (error) throw error
  return (data ?? []) as RecipeWithPhotos[]
}

export async function popularTags(limit = 15): Promise<[string, number][]> {
  const { data, error } = await db.rpc('public_tag_counts', { p_limit: limit })
  if (error) throw error
  return ((data ?? []) as { tag: string; recipe_count: number }[]).map((r) => [r.tag, Number(r.recipe_count)])
}

export type PublicCookbook = Cookbook & { recipe_count: number; cover_thumb: string | null }

export async function listPublicCookbooks(limit = 12, ownerId?: string): Promise<PublicCookbook[]> {
  let q = db
    .from('cookbooks')
    .select('*, cookbook_recipes(position, created_at, recipes(recipe_photos(*)))')
    .eq('is_public', true)
  if (ownerId) q = q.eq('owner_id', ownerId)
  const { data, error } = await q.order('updated_at', { ascending: false }).limit(limit)
  if (error) throw error
  type Row = Cookbook & {
    cookbook_recipes: { position: number; created_at: string; recipes: { recipe_photos: RecipePhoto[] } | null }[]
  }
  return ((data ?? []) as unknown as Row[]).map(({ cookbook_recipes, ...cookbook }) => {
    const available = [...cookbook_recipes]
      .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
      .filter((l) => l.recipes)
    const cover = available.map((l) => ownerPhotos(l.recipes!)[0]).find(Boolean)
    return {
      ...cookbook,
      recipe_count: available.length,
      cover_thumb: cover ? (cover.thumb_path ?? cover.storage_path) : null,
    }
  })
}

export async function getStats(recipeIds: string[]): Promise<Record<string, Stats>> {
  if (!recipeIds.length) return {}
  const { data, error } = await db.from('recipe_stats').select('*').in('recipe_id', recipeIds)
  if (error) throw error
  return Object.fromEntries(
    ((data ?? []) as ({ recipe_id: string } & Stats)[]).map((s) => [
      s.recipe_id,
      { like_count: Number(s.like_count), save_count: Number(s.save_count) },
    ]),
  )
}

async function mine(table: 'likes' | 'saves', userId: string, recipeIds: string[]): Promise<Set<string>> {
  if (!recipeIds.length) return new Set()
  const { data, error } = await db.from(table).select('recipe_id').eq('user_id', userId).in('recipe_id', recipeIds)
  if (error) throw error
  return new Set(((data ?? []) as { recipe_id: string }[]).map((r) => r.recipe_id))
}

export const myLikes = (userId: string, ids: string[]) => mine('likes', userId, ids)
export const mySaves = (userId: string, ids: string[]) => mine('saves', userId, ids)

async function toggleRow(table: 'likes' | 'saves', userId: string, recipeId: string, on: boolean) {
  if (on) {
    const { error } = await db.from(table).insert({ recipe_id: recipeId, user_id: userId })
    if (error && error.code !== '23505') {
      if (error.code === '42501') throw new Error('Only public recipes can be liked or saved.')
      throw error
    }
  } else {
    const { error } = await db.from(table).delete().eq('recipe_id', recipeId).eq('user_id', userId)
    if (error) throw error
  }
}

export const setLiked = (userId: string, recipeId: string, on: boolean) => toggleRow('likes', userId, recipeId, on)
export const setSaved = (userId: string, recipeId: string, on: boolean) => toggleRow('saves', userId, recipeId, on)

export type SavedItem = { recipe_id: string; created_at: string; recipes: RecipeWithPhotos | null }

// Saved recipes, newest first. `recipes` is null if it was deleted or made private.
export async function listSaved(userId: string): Promise<SavedItem[]> {
  const { data, error } = await db
    .from('saves')
    .select('recipe_id, created_at, recipes(*, recipe_photos(*))')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as unknown as SavedItem[]
}
