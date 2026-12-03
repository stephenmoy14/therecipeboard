import { db } from './supabase'
import type { RecipeWithPhotos } from './types'

export type Stats = { like_count: number; save_count: number }

// Explore loads the newest public recipes and filters them in the browser.
// Fine while there are a few hundred; move search to the database after that.
const EXPLORE_LIMIT = 300

export async function listPublicRecipes(): Promise<RecipeWithPhotos[]> {
  const { data, error } = await db
    .from('recipes')
    .select('*, recipe_photos(*)')
    .eq('visibility', 'public')
    .order('created_at', { ascending: false })
    .limit(EXPLORE_LIMIT)
  if (error) throw error
  return (data ?? []) as RecipeWithPhotos[]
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
