import { getProfileCards } from './recipes'
import { db } from './supabase'
import type { ProfileCard } from './types'

// "What's new": what other people did lately in cookbooks you belong to, plus
// "I made this" photos on your recipes. Built from tables you can already read.

export type Activity =
  | { kind: 'recipe'; at: string; actor: string; cookbookId: string; recipeId: string; title: string }
  | { kind: 'comment'; at: string; actor: string; cookbookId: string; recipeId: string; title: string; body: string }
  | { kind: 'member'; at: string; actor: string; cookbookId: string }
  | { kind: 'made'; at: string; actor: string; recipeId: string; title: string }

const DAYS = 30
const EACH = 20

export async function loadActivity(userId: string, cookbookIds: string[]): Promise<{ items: Activity[]; people: Record<string, ProfileCard> }> {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString()
  const ids = cookbookIds.length ? cookbookIds : ['00000000-0000-0000-0000-000000000000']

  const [added, comments, members, mine] = await Promise.all([
    db.from('cookbook_recipes').select('created_at, added_by, cookbook_id, recipes(id, title)')
      .in('cookbook_id', ids).neq('added_by', userId).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(EACH),
    db.from('comments').select('created_at, author_id, cookbook_id, recipe_id, body, recipes(title)')
      .in('cookbook_id', ids).neq('author_id', userId).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(EACH),
    db.from('cookbook_members').select('created_at, user_id, cookbook_id')
      .in('cookbook_id', ids).neq('user_id', userId).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(EACH),
    db.from('recipes').select('id').eq('owner_id', userId),
  ])
  for (const r of [added, comments, members, mine]) if (r.error) throw r.error

  const myRecipeIds = ((mine.data ?? []) as { id: string }[]).map((r) => r.id)
  const made = myRecipeIds.length
    ? await db.from('recipe_photos').select('created_at, uploaded_by, recipe_id, recipes(title)')
        .eq('kind', 'made_this').in('recipe_id', myRecipeIds).neq('uploaded_by', userId).gte('created_at', since)
        .order('created_at', { ascending: false }).limit(EACH)
    : { data: [], error: null }
  if (made.error) throw made.error

  type R = Record<string, unknown> & { recipes: { id?: string; title: string } | null }
  const items: Activity[] = [
    ...((added.data ?? []) as unknown as R[]).filter((r) => r.recipes).map((r) => ({
      kind: 'recipe' as const, at: r.created_at as string, actor: r.added_by as string,
      cookbookId: r.cookbook_id as string, recipeId: r.recipes!.id as string, title: r.recipes!.title,
    })),
    ...((comments.data ?? []) as unknown as R[]).filter((r) => r.recipes).map((r) => ({
      kind: 'comment' as const, at: r.created_at as string, actor: r.author_id as string,
      cookbookId: r.cookbook_id as string, recipeId: r.recipe_id as string, title: r.recipes!.title, body: r.body as string,
    })),
    ...((members.data ?? []) as unknown as R[]).map((r) => ({
      kind: 'member' as const, at: r.created_at as string, actor: r.user_id as string, cookbookId: r.cookbook_id as string,
    })),
    ...((made.data ?? []) as unknown as R[]).filter((r) => r.recipes).map((r) => ({
      kind: 'made' as const, at: r.created_at as string, actor: r.uploaded_by as string,
      recipeId: r.recipe_id as string, title: r.recipes!.title,
    })),
  ]
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 25)

  const people = await getProfileCards(items.map((i) => i.actor))
  return { items, people }
}

const SEEN_KEY = 'activity-seen-at'
export function lastSeen(): string {
  try { return localStorage.getItem(SEEN_KEY) ?? '' } catch { return '' }
}
export function markSeen(at: string) {
  try { localStorage.setItem(SEEN_KEY, at) } catch { /* not remembered */ }
}
