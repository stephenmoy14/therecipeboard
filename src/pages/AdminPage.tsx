import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { toast } from '../components/Toast'
import {
  REASONS, adminRemove, adminUnpublish, dismissReports, listReports, useIsAdmin, type ReportRow,
} from '../lib/moderation'
import { timeAgo } from '../lib/comments'
import { useSignedUrls } from '../lib/useSignedUrls'

const REASON_LABEL = Object.fromEntries(REASONS.map((r) => [r.key, r.label]))
const TYPE_LABEL = { recipe: 'Recipe', cookbook: 'Cookbook', comment: 'Comment', photo: 'Photo' } as const

function targetLink(r: ReportRow): string | null {
  if (r.target_type === 'cookbook') return `/cookbooks/${r.target_id}`
  return r.recipe_id ? `/recipes/${r.recipe_id}` : null
}

// Reports queue for admins. Several reports about the same thing show once.
export function AdminPage() {
  const { user } = useAuth()
  const isAdmin = useIsAdmin()
  const [status, setStatus] = useState<ReportRow['status']>('open')
  const [rows, setRows] = useState<ReportRow[] | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    try {
      setRows(await listReports(status))
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
      setRows([])
    }
  }, [status])

  useEffect(() => {
    if (!isAdmin) return
    setRows(null)
    load()
  }, [isAdmin, load])

  // One card per reported thing, newest report first.
  const grouped = (rows ?? []).filter(
    (r, i, all) => all.findIndex((x) => x.target_type === r.target_type && x.target_id === r.target_id) === i,
  )
  const urls = useSignedUrls(grouped.map((r) => r.thumb_path ?? r.storage_path))

  if (!isAdmin) {
    return <section className="page"><h1>Reports</h1><p className="muted">Only admins can see this page.</p></section>
  }

  async function act(r: ReportRow, label: string, work: () => Promise<void>) {
    setBusy(r.target_id)
    try {
      await work()
      toast(label)
      await load()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <section className="page narrow-wide">
      <h1>Reports</h1>
      <div className="tabs" role="tablist">
        {(['open', 'resolved', 'dismissed'] as const).map((s) => (
          <button key={s} role="tab" aria-selected={status === s} className={status === s ? 'active' : ''} onClick={() => setStatus(s)}>
            {s[0].toUpperCase() + s.slice(1)}
          </button>
        ))}
      </div>

      {!rows && <p className="muted">Loading…</p>}
      {rows?.length === 0 && <p className="muted">{status === 'open' ? 'Nothing to review. 🎉' : 'None.'}</p>}

      <ul className="report-list">
        {grouped.map((r) => {
          const all = (rows ?? []).filter((x) => x.target_type === r.target_type && x.target_id === r.target_id)
          const link = targetLink(r)
          const img = r.thumb_path ?? r.storage_path
          return (
            <li key={`${r.target_type}:${r.target_id}`} className="report">
              <div className="report-head">
                <span className="tag">{TYPE_LABEL[r.target_type]}</span>
                <strong>{r.target_label}</strong>
                <span className="muted">by {r.target_owner}{r.still_public ? '' : ' · no longer public'}</span>
              </div>
              {img && urls[img] && <img className="report-photo" src={urls[img]} alt="" />}
              <ul className="report-reasons">
                {all.map((x) => (
                  <li key={x.id}>
                    <strong>{REASON_LABEL[x.reason]}</strong>
                    <span className="muted"> · {x.reporter} · {timeAgo(x.created_at)}</span>
                    {x.details && <p className="report-details">{x.details}</p>}
                  </li>
                ))}
              </ul>
              {status === 'open' && user && (
                <div className="row wrap">
                  {link && <Link to={link} className="btn btn-small">View</Link>}
                  {(r.target_type === 'recipe' || r.target_type === 'cookbook') && r.still_public && (
                    <button className="btn btn-small btn-danger" disabled={busy === r.target_id}
                      onClick={() => act(r, 'Made private', () => adminUnpublish(r.target_type as 'recipe' | 'cookbook', r.target_id))}>
                      Make private
                    </button>
                  )}
                  {(r.target_type === 'comment' || r.target_type === 'photo') && r.still_public && (
                    <button className="btn btn-small btn-danger" disabled={busy === r.target_id}
                      onClick={() => confirm(`Delete this ${r.target_type}?`) &&
                        act(r, 'Deleted', () => adminRemove(r.target_type as 'comment' | 'photo', r.target_id))}>
                      Delete
                    </button>
                  )}
                  <button className="btn btn-small" disabled={busy === r.target_id}
                    onClick={() => act(r, 'Dismissed', () => dismissReports(r.target_type, r.target_id, user.id))}>
                    Dismiss
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ul>
      <p className="muted hint">
        “Make private” takes a recipe or cookbook out of public view; the owner keeps it and can still use it privately.
      </p>
    </section>
  )
}
