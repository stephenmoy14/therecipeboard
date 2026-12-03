import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { removePhotoFiles } from './photos'
import { db } from './supabase'

export type ReportTarget = 'recipe' | 'cookbook' | 'comment' | 'photo'
export type ReportReason = 'spam' | 'offensive' | 'copyright' | 'other'
export const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam or advertising' },
  { key: 'offensive', label: 'Offensive or inappropriate' },
  { key: 'copyright', label: 'Copied from someone else without permission' },
  { key: 'other', label: 'Something else' },
]

export async function reportContent(type: ReportTarget, id: string, reason: ReportReason, details: string) {
  const { error } = await db.from('reports').insert({ target_type: type, target_id: id, reason, details: details.trim() || null })
  if (error) {
    if (error.code === '23505') return // already reported by you
    throw error
  }
}

export function useIsAdmin(): boolean {
  const { user } = useAuth()
  const [admin, setAdmin] = useState(false)
  useEffect(() => {
    if (!user) return setAdmin(false)
    let cancelled = false
    ;(async () => {
      const { data } = await db.rpc('is_admin')
      if (!cancelled) setAdmin(data === true)
    })()
    return () => {
      cancelled = true
    }
  }, [user])
  return admin
}

export type ReportRow = {
  id: string
  target_type: ReportTarget
  target_id: string
  reason: ReportReason
  details: string | null
  status: 'open' | 'resolved' | 'dismissed'
  created_at: string
  reporter: string
  target_label: string
  target_owner: string
  target_owner_id: string | null
  recipe_id: string | null
  storage_path: string | null
  thumb_path: string | null
  still_public: boolean
  report_count: number
}

export async function listReports(status: ReportRow['status']): Promise<ReportRow[]> {
  const { data, error } = await db.rpc('admin_report_list', { p_status: status })
  if (error) throw error
  return (data ?? []) as ReportRow[]
}

export async function adminUnpublish(type: 'recipe' | 'cookbook', id: string) {
  const { error } = await db.rpc('admin_unpublish', { p_type: type, p_id: id })
  if (error) throw error
}

export async function adminRemove(type: 'comment' | 'photo', id: string) {
  const { data, error } = await db.rpc('admin_remove', { p_type: type, p_id: id })
  if (error) throw error
  await removePhotoFiles((data ?? []) as string[])
}

export async function dismissReports(type: ReportTarget, targetId: string, adminId: string) {
  const { error } = await db
    .from('reports')
    .update({ status: 'dismissed', resolved_by: adminId, resolved_at: new Date().toISOString() })
    .eq('target_type', type)
    .eq('target_id', targetId)
    .eq('status', 'open')
  if (error) throw error
}
