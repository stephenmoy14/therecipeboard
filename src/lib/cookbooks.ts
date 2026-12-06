import { db } from './supabase'
import { getProfileCards, ownerPhotos } from './recipes'
import type { ProfileCard, RecipePhoto, RecipeWithPhotos } from './types'

export type Role = 'owner' | 'co_owner' | 'contributor' | 'viewer'

export type Cookbook = {
  id: string
  owner_id: string
  name: string
  description: string | null
  cover_path: string | null
  is_public: boolean
  created_at: string
  updated_at: string
}

export type CookbookSummary = Cookbook & { role: Role; recipe_count: number; cover_thumb: string | null }

// A row in cookbook_recipes. `recipes` is null when the recipe was deleted or
// isn't visible to you any more → shown as a "no longer available" card.
export type CookbookLink = {
  id: string
  recipe_id: string | null
  added_by: string
  section_id: string | null
  position: number
  created_at: string
  recipes: RecipeWithPhotos | null
}

export type CookbookDetail = {
  cookbook: Cookbook
  role: Role | null
  // Only members see who the members are; visitors get the owner and a count.
  members: { user_id: string; role: Role; card?: ProfileCard }[]
  memberCount: number
  owner?: ProfileCard
  sections: Section[]
  links: CookbookLink[]
}

// A section inside a cookbook ("Thanksgiving"). Recipes without one show under "Other".
export type Section = { id: string; cookbook_id: string; name: string; position: number }

export function canMoveLink(link: CookbookLink, role: Role | null, userId: string): boolean {
  return canManage(role) || (role === 'contributor' && link.added_by === userId)
}

export const ROLE_LABEL: Record<Role, string> = {
  owner: 'Owner',
  co_owner: 'Co-owner',
  contributor: 'Contributor',
  viewer: 'Viewer',
}

export const canContribute = (role: Role | null) => role === 'owner' || role === 'co_owner' || role === 'contributor'
export const canManage = (role: Role | null) => role === 'owner' || role === 'co_owner'

// Leak rule: only your own recipes, or public ones, can go into a cookbook.
export function canAddRecipe(recipe: { owner_id: string; visibility: string }, userId: string, cookbook?: Cookbook) {
  if (cookbook?.is_public && recipe.visibility !== 'public') return false
  return recipe.owner_id === userId || recipe.visibility === 'public'
}

export function canRemoveLink(link: CookbookLink, role: Role | null, userId: string): boolean {
  if (canManage(role)) return true
  if (role === 'contributor' && link.added_by === userId) return true
  return link.recipes?.owner_id === userId
}

function sortLinks<T extends { position: number; created_at: string }>(links: T[]): T[] {
  return [...links].sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at))
}

type SummaryRow = {
  role: Role
  cookbooks:
    | (Cookbook & {
        cookbook_recipes: {
          position: number
          created_at: string
          recipes: { recipe_photos: RecipePhoto[] } | null
        }[]
      })
    | null
}

export async function listMyCookbooks(userId: string): Promise<CookbookSummary[]> {
  const { data, error } = await db
    .from('cookbook_members')
    .select('role, cookbooks(*, cookbook_recipes(position, created_at, recipes(recipe_photos(*))))')
    .eq('user_id', userId)
  if (error) throw error

  return ((data ?? []) as unknown as SummaryRow[])
    .filter((row) => row.cookbooks)
    .map(({ role, cookbooks }) => {
      const { cookbook_recipes, ...cookbook } = cookbooks!
      const available = sortLinks(cookbook_recipes).filter((l) => l.recipes)
      const coverPhoto = available.map((l) => ownerPhotos(l.recipes!)[0]).find(Boolean)
      return {
        ...cookbook,
        role,
        recipe_count: available.length,
        cover_thumb: coverPhoto ? (coverPhoto.thumb_path ?? coverPhoto.storage_path) : null,
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name))
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getCookbook(id: string, userId: string | null): Promise<CookbookDetail | null> {
  if (!UUID.test(id)) return null
  const [cb, members, links, count, sections] = await Promise.all([
    db.from('cookbooks').select('*').eq('id', id).maybeSingle(),
    db.from('cookbook_members').select('user_id, role').eq('cookbook_id', id),
    db
      .from('cookbook_recipes')
      .select('id, recipe_id, added_by, section_id, position, created_at, recipes(*, recipe_photos(*))')
      .eq('cookbook_id', id),
    db.rpc('cookbook_member_count', { p_cookbook_id: id }),
    db.from('cookbook_sections').select('*').eq('cookbook_id', id).order('position').order('created_at'),
  ])
  if (cb.error) throw cb.error
  if (!cb.data) return null
  if (members.error) throw members.error
  if (links.error) throw links.error
  if (sections.error) throw sections.error
  const cookbook = cb.data as Cookbook

  const memberRows = (members.data ?? []) as { user_id: string; role: Role }[]
  const cards = await getProfileCards([...memberRows.map((m) => m.user_id), cookbook.owner_id])
  const order: Role[] = ['owner', 'co_owner', 'contributor', 'viewer']

  return {
    cookbook,
    role: userId ? (memberRows.find((m) => m.user_id === userId)?.role ?? null) : null,
    members: memberRows
      .map((m) => ({ ...m, card: cards[m.user_id] }))
      .sort((a, b) => order.indexOf(a.role) - order.indexOf(b.role)),
    memberCount: count.error ? memberRows.length : Number(count.data ?? memberRows.length),
    owner: cards[cookbook.owner_id],
    sections: (sections.data ?? []) as Section[],
    links: sortLinks((links.data ?? []) as unknown as CookbookLink[]),
  }
}

export async function createCookbook(ownerId: string, name: string, description: string | null): Promise<string> {
  const { data, error } = await db
    .from('cookbooks')
    .insert({ owner_id: ownerId, name, description })
    .select('id')
    .single()
  if (error) throw error
  return (data as { id: string }).id
}

export async function updateCookbook(id: string, fields: Partial<Pick<Cookbook, 'name' | 'description'>>) {
  const { error } = await db.from('cookbooks').update(fields).eq('id', id)
  if (error) throw error
}

export async function deleteCookbook(id: string) {
  const { error } = await db.from('cookbooks').delete().eq('id', id)
  if (error) throw error
}

export async function addRecipeToCookbook(cookbookId: string, recipeId: string, userId: string, sectionId: string | null = null) {
  // New recipes go to the end.
  const { data: last } = await db
    .from('cookbook_recipes')
    .select('position')
    .eq('cookbook_id', cookbookId)
    .order('position', { ascending: false })
    .limit(1)
    .maybeSingle()
  const position = ((last as { position: number } | null)?.position ?? -1) + 1

  const { error } = await db
    .from('cookbook_recipes')
    .insert({ cookbook_id: cookbookId, recipe_id: recipeId, added_by: userId, position, section_id: sectionId })
  if (error) {
    if (error.code === '23505') return // already in this cookbook
    if (error.code === '42501') throw new Error("You can't add this recipe here. Only your own or public recipes can go in a cookbook — make a copy first.")
    throw error
  }
}

export async function removeLink(linkId: string) {
  const { data, error } = await db.from('cookbook_recipes').delete().eq('id', linkId).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't remove this recipe from the cookbook.")
}

export async function removeRecipeFromCookbook(cookbookId: string, recipeId: string) {
  const { data, error } = await db
    .from('cookbook_recipes')
    .delete()
    .eq('cookbook_id', cookbookId)
    .eq('recipe_id', recipeId)
    .select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't remove this recipe from the cookbook.")
}

// Which of your cookbooks already hold this recipe.
export async function cookbookIdsForRecipe(recipeId: string): Promise<Set<string>> {
  const { data, error } = await db.from('cookbook_recipes').select('cookbook_id').eq('recipe_id', recipeId)
  if (error) throw error
  return new Set(((data ?? []) as { cookbook_id: string }[]).map((r) => r.cookbook_id))
}

// ---- Sections ----

export async function createSection(cookbookId: string, name: string, position: number): Promise<Section> {
  const { data, error } = await db
    .from('cookbook_sections')
    .insert({ cookbook_id: cookbookId, name, position })
    .select('*')
    .single()
  if (error) throw error
  return data as Section
}

export async function renameSection(id: string, name: string) {
  const { error } = await db.from('cookbook_sections').update({ name }).eq('id', id)
  if (error) throw error
}

// Recipes in it move to "Other"; nothing is deleted.
export async function deleteSection(id: string) {
  const { error } = await db.from('cookbook_sections').delete().eq('id', id)
  if (error) throw error
}

// Save a new order: positions 0..n in the order given.
export async function reorderSections(ordered: Section[]) {
  for (let i = 0; i < ordered.length; i++) {
    if (ordered[i].position === i) continue
    const { error } = await db.from('cookbook_sections').update({ position: i }).eq('id', ordered[i].id)
    if (error) throw error
  }
}

export async function moveLinkToSection(linkId: string, sectionId: string | null) {
  const { data, error } = await db.from('cookbook_recipes').update({ section_id: sectionId }).eq('id', linkId).select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't move this recipe.")
}
