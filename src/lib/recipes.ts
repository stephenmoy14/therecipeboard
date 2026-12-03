import { db, supabase } from './supabase'
import { BUCKET, removePhotoFiles, uploadRecipePhoto } from './photos'
import type { ProfileCard, Recipe, RecipeInput, RecipePhoto, RecipeWithPhotos } from './types'

export function ownerPhotos(recipe: { recipe_photos?: RecipePhoto[] }): RecipePhoto[] {
  return (recipe.recipe_photos ?? [])
    .filter((p) => p.kind === 'owner')
    .sort((a, b) => a.position - b.position)
}

export function totalMinutes(r: Pick<Recipe, 'prep_min' | 'cook_min'>): number | null {
  const total = (r.prep_min ?? 0) + (r.cook_min ?? 0)
  return total > 0 ? total : null
}

export function formatMinutes(min: number | null): string | null {
  if (!min) return null
  if (min < 60) return `${min} min`
  const h = Math.floor(min / 60)
  const m = min % 60
  return m ? `${h} hr ${m} min` : `${h} hr`
}

// All Recipes: everything you own, plus every recipe in a cookbook you belong to.
// RLS still decides what comes back, so a recipe someone else linked and then
// made private simply doesn't appear.
export async function listAllRecipes(userId: string): Promise<RecipeWithPhotos[]> {
  const [own, memberships] = await Promise.all([
    db.from('recipes').select('*, recipe_photos(*)').eq('owner_id', userId),
    db.from('cookbook_members').select('cookbook_id').eq('user_id', userId),
  ])
  if (own.error) throw own.error
  if (memberships.error) throw memberships.error
  const mine = (own.data ?? []) as RecipeWithPhotos[]

  const cookbookIds = ((memberships.data ?? []) as { cookbook_id: string }[]).map((m) => m.cookbook_id)
  if (!cookbookIds.length) return mine

  const links = await db
    .from('cookbook_recipes')
    .select('recipe_id')
    .in('cookbook_id', cookbookIds)
    .not('recipe_id', 'is', null)
  if (links.error) throw links.error
  const ownIds = new Set(mine.map((r) => r.id))
  const sharedIds = [
    ...new Set(((links.data ?? []) as { recipe_id: string }[]).map((l) => l.recipe_id)),
  ].filter((id) => !ownIds.has(id))
  if (!sharedIds.length) return mine

  const shared = await db.from('recipes').select('*, recipe_photos(*)').in('id', sharedIds)
  if (shared.error) throw shared.error
  return [...mine, ...((shared.data ?? []) as RecipeWithPhotos[])]
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getRecipe(id: string): Promise<RecipeWithPhotos | null> {
  if (!UUID.test(id)) return null
  const { data, error } = await db
    .from('recipes')
    .select('*, recipe_photos(*)')
    .eq('id', id)
    .maybeSingle()
  if (error) throw error
  return data as RecipeWithPhotos | null
}

export async function getProfileCards(userIds: string[]): Promise<Record<string, ProfileCard>> {
  const ids = [...new Set(userIds.filter(Boolean))]
  if (!ids.length) return {}
  const { data, error } = await db.from('profile_cards').select('*').in('user_id', ids)
  if (error) throw error
  return Object.fromEntries(((data ?? []) as ProfileCard[]).map((p) => [p.user_id, p]))
}

// The editor's view of the gallery: photos already saved, plus files to upload.
export type GalleryItem =
  | { kind: 'saved'; photo: RecipePhoto }
  | { kind: 'new'; file: File; previewUrl: string; key: string; imported?: boolean }

export function galleryHasImported(gallery: GalleryItem[]): boolean {
  return gallery.some((g) => (g.kind === 'new' ? !!g.imported : g.photo.imported))
}

export async function saveRecipe(opts: {
  recipeId: string | null
  ownerId: string
  input: RecipeInput
  gallery: GalleryItem[]
  removed: RecipePhoto[]
  importedFrom?: string | null
  onProgress?: (message: string) => void
}): Promise<string> {
  const { ownerId, input, gallery, removed, onProgress } = opts
  let recipeId = opts.recipeId

  // Removed photos go first: a recipe can't turn public while it still has
  // photos imported from another website.
  if (recipeId && removed.length) {
    const { error } = await db.from('recipe_photos').delete().in('id', removed.map((p) => p.id))
    if (error) throw error
    await removePhotoFiles(removed.flatMap((p) => [p.storage_path, p.thumb_path]))
  }

  if (recipeId) {
    const { error } = await db.from('recipes').update(input).eq('id', recipeId)
    if (error) throw error
  } else {
    const { data, error } = await db
      .from('recipes')
      .insert({ ...input, owner_id: ownerId, imported_from: opts.importedFrom ?? null })
      .select('id')
      .single()
    if (error) throw error
    recipeId = (data as { id: string }).id
  }

  const newCount = gallery.filter((g) => g.kind === 'new').length
  let uploaded = 0
  for (let position = 0; position < gallery.length; position++) {
    const item = gallery[position]
    if (item.kind === 'saved') {
      if (item.photo.position !== position) {
        const { error } = await db.from('recipe_photos').update({ position }).eq('id', item.photo.id)
        if (error) throw error
      }
    } else {
      uploaded++
      onProgress?.(`Uploading photo ${uploaded} of ${newCount}…`)
      const paths = await uploadRecipePhoto(recipeId, item.file)
      const { error } = await db
        .from('recipe_photos')
        .insert({ recipe_id: recipeId, ...paths, position, kind: 'owner', imported: !!item.imported })
      if (error) {
        await removePhotoFiles([paths.storage_path, paths.thumb_path])
        throw error
      }
    }
  }

  return recipeId
}

export async function deleteRecipe(recipe: RecipeWithPhotos): Promise<void> {
  // Files first: the storage delete rule checks that you own the recipe, which
  // can't be checked once the recipe row is gone.
  await removePhotoFiles((recipe.recipe_photos ?? []).flatMap((p) => [p.storage_path, p.thumb_path]))
  const { error } = await db.from('recipes').delete().eq('id', recipe.id)
  if (error) throw error
}

// "Make a copy": the database copies the text (and sets the "Adapted from"
// credit and the stay-private flag); the app copies the owner's photos.
export async function copyRecipe(source: RecipeWithPhotos): Promise<string> {
  const { data, error } = await db.rpc('fork_recipe', { p_recipe_id: source.id })
  if (error) throw error
  const newId = data as string

  const bucket = supabase.storage.from(BUCKET)
  const photos = ownerPhotos(source)
  for (let position = 0; position < photos.length; position++) {
    const photo = photos[position]
    try {
      const copied: { storage_path: string; thumb_path: string | null } = { storage_path: '', thumb_path: null }
      for (const key of ['storage_path', 'thumb_path'] as const) {
        const from = photo[key]
        if (!from) continue
        const { data: blob, error: dlError } = await bucket.download(from)
        if (dlError || !blob) throw dlError ?? new Error('Download failed')
        const to = `${newId}/${from.split('/').pop()}`
        const { error: upError } = await bucket.upload(to, blob, { contentType: blob.type, cacheControl: '31536000' })
        if (upError) throw upError
        copied[key] = to
      }
      const { error: rowError } = await db
        .from('recipe_photos')
        .insert({ recipe_id: newId, ...copied, position, kind: 'owner', imported: photo.imported })
      if (rowError) throw rowError
    } catch (e) {
      // A missing photo shouldn't lose the copy; the text is already saved.
      console.error('Could not copy a photo', e)
    }
  }
  return newId
}
