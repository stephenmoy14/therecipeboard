// Hand-written for now. Later: `supabase gen types typescript --schema recipes`.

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
