import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { REASONS, reportContent, type ReportReason, type ReportTarget } from '../lib/moderation'
import { MenuItem } from './Menu'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

const NOUN: Record<ReportTarget, string> = { recipe: 'recipe', cookbook: 'cookbook', comment: 'comment', photo: 'photo' }

// variant "link": small text link (comments); "menu": an item in a ⋯ menu.
export function ReportButton({ type, id, variant = 'link' }: { type: ReportTarget; id: string; variant?: 'link' | 'menu' | 'button' }) {
  const { user } = useAuth()
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [details, setDetails] = useState('')
  const [sending, setSending] = useState(false)
  if (!user) return null

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!reason) return
    setSending(true)
    try {
      await reportContent(type, id, reason, details)
      toast('Thanks — we’ll take a look.')
      setOpen(false)
    } catch (err) {
      toast(errorMessage(err), 'error')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      {variant === 'menu' ? (
        <MenuItem icon="flag" onClick={() => setOpen(true)}>Report</MenuItem>
      ) : (
        <button className={variant === 'button' ? 'btn' : 'link-btn'} onClick={() => setOpen(true)}>Report</button>
      )}
      {open && (
        <Modal title={`Report this ${NOUN[type]}`} onClose={() => setOpen(false)}>
          <form onSubmit={submit} className="stack">
            <div className="stack-tight">
              {REASONS.map((r) => (
                <label key={r.key} className="radio">
                  <input type="radio" name="reason" checked={reason === r.key} onChange={() => setReason(r.key)} />
                  {r.label}
                </label>
              ))}
            </div>
            <label className="field">
              <span>Anything we should know? (optional)</span>
              <textarea rows={3} maxLength={1000} value={details} onChange={(e) => setDetails(e.target.value)}
                placeholder={reason === 'copyright' ? 'Where is the original?' : ''} />
            </label>
            <p className="muted hint">The person who posted it won't see who reported it.</p>
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setOpen(false)}>Cancel</button>
              <button className="btn btn-primary" disabled={!reason || sending}>{sending ? 'Sending…' : 'Send report'}</button>
            </div>
          </form>
        </Modal>
      )}
    </>
  )
}
