import { db } from './supabase'
import type { Role } from './cookbooks'

export type InviteRole = Exclude<Role, 'owner'>

export type Invite = {
  id: string
  cookbook_id: string
  code: string
  role: InviteRole
  created_by: string
  expires_at: string | null
  max_uses: number | null
  uses: number
  created_at: string
}

export type InvitePreview = {
  cookbook_id: string
  cookbook_name: string
  role: InviteRole
  invited_by: string
  status: 'ok' | 'expired' | 'used_up'
}

export const ROLE_HELP: Record<InviteRole, string> = {
  viewer: 'Can see the recipes and comment',
  contributor: 'Can also add and remove their own recipes',
  co_owner: 'Can manage everything except deleting the cookbook',
}

export function inviteUrl(code: string): string {
  return `${window.location.origin}/join/${encodeURIComponent(code)}`
}

export function isInviteActive(i: Invite): boolean {
  if (i.expires_at && new Date(i.expires_at) < new Date()) return false
  if (i.max_uses != null && i.uses >= i.max_uses) return false
  return true
}

export async function listInvites(cookbookId: string): Promise<Invite[]> {
  const { data, error } = await db
    .from('invites')
    .select('*')
    .eq('cookbook_id', cookbookId)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as Invite[]
}

export async function createInvite(opts: {
  cookbookId: string
  userId: string
  role: InviteRole
  expiresInDays: number | null
  maxUses: number | null
}): Promise<Invite> {
  const expires_at = opts.expiresInDays
    ? new Date(Date.now() + opts.expiresInDays * 86_400_000).toISOString()
    : null
  const { data, error } = await db
    .from('invites')
    .insert({
      cookbook_id: opts.cookbookId,
      created_by: opts.userId,
      role: opts.role,
      expires_at,
      max_uses: opts.maxUses,
    })
    .select('*')
    .single()
  if (error) throw error
  return data as Invite
}

export async function deleteInvite(id: string) {
  const { error } = await db.from('invites').delete().eq('id', id)
  if (error) throw error
}

export async function previewInvite(code: string): Promise<InvitePreview | null> {
  const { data, error } = await db.rpc('invite_preview', { p_code: code })
  if (error) throw error
  const rows = (data ?? []) as InvitePreview[]
  return rows[0] ?? null
}

export async function redeemInvite(code: string): Promise<string> {
  const { data, error } = await db.rpc('redeem_invite', { p_code: code })
  if (error) throw error
  return data as string
}

export async function isMember(cookbookId: string, userId: string): Promise<boolean> {
  const { data, error } = await db
    .from('cookbook_members')
    .select('id')
    .eq('cookbook_id', cookbookId)
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return !!data
}

export async function setMemberRole(cookbookId: string, userId: string, role: InviteRole) {
  const { data, error } = await db
    .from('cookbook_members')
    .update({ role })
    .eq('cookbook_id', cookbookId)
    .eq('user_id', userId)
    .select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't change this member's role.")
}

// Also used to leave a cookbook (userId = yourself).
export async function removeMember(cookbookId: string, userId: string) {
  const { data, error } = await db
    .from('cookbook_members')
    .delete()
    .eq('cookbook_id', cookbookId)
    .eq('user_id', userId)
    .select('id')
  if (error) throw error
  if (!data?.length) throw new Error("You can't remove this member.")
}

export async function transferOwnership(cookbookId: string, newOwnerId: string) {
  const { error } = await db.rpc('transfer_ownership', { p_cookbook_id: cookbookId, p_new_owner: newOwnerId })
  if (error) throw error
}
