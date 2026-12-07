// Hand-written for now. Later: `supabase gen types typescript --schema recipes`.
import type { Ingredient, Step } from './ingredients'

export type Profile = {
  user_id: string
  display_name: string
  avatar_url: string | null
  bio: string | null
  is_public: boolean
  deleted_at: string | null
  created_at: string
}

export type ProfileCard = {
  user_id: string
  display_name: string
  avatar_url: string | null
  bio: string | null
  has_profile_page: boolean
}

export type Visibility = 'private' | 'public'

export type RecipePhoto = {
  id: string
  recipe_id: string
  storage_path: string
  thumb_path: string | null
  position: number
  uploaded_by: string
  kind: 'owner' | 'made_this'
  imported: boolean // brought in from another website; can't be public
  created_at: string
}

export type Recipe = {
  id: string
  owner_id: string
  title: string
  description: string | null
  source_name: string | null
  servings: number | null
  prep_min: number | null
  cook_min: number | null
  ingredients: Ingredient[]
  steps: Step[]
  tags: string[]
  visibility: Visibility
  forked_from_id: string | null
  original_author_id: string | null
  from_private: boolean
  imported_from: string | null
  diet: string[]
  created_at: string
  updated_at: string
}

export type RecipeWithPhotos = Recipe & { recipe_photos: RecipePhoto[] }

// Fields the editor writes.
export type RecipeInput = Pick<
  Recipe,
  'title' | 'description' | 'source_name' | 'servings' | 'prep_min' | 'cook_min' | 'ingredients' | 'steps' | 'tags' | 'visibility' | 'diet'
>
