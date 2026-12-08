import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { ROLE_LABEL, canManage, type CookbookDetail } from '../lib/cookbooks'
import {
  ROLE_HELP, createInvite, deleteInvite, inviteUrl, isInviteActive, listInvites, removeMember, setMemberRole,
  transferOwnership, type Invite, type InviteRole,
} from '../lib/sharing'
import { Avatar } from './Avatar'
import { Modal } from './Modal'
import { toast } from './Toast'
import { Icon } from './Icon'

const INVITE_ROLES: InviteRole[] = ['viewer', 'contributor', 'co_owner']
const EXPIRY = [
  { days: 7, label: '7 days' },
  { days: 30, label: '30 days' },
  { days: 0, label: 'Never' },
]
const USES = [
  { n: 0, label: 'No limit' },
  { n: 1, label: '1 person' },
  { n: 10, label: '10 people' },
]

async function copy(text: string) {
  try {
    await navigator.clipboard.writeText(text)
    toast('Link copied')
  } catch {
    window.prompt('Copy this link:', text)
  }
}

async function shareLink(text: string, cookbookName: string) {
  if (navigator.share) {
    try {
      await navigator.share({ title: `Join ${cookbookName} on The Recipe Board`, url: text })
      return
    } catch {
      /* cancelled → fall back to copy */
    }
  }
  await copy(text)
}

function describeInvite(i: Invite): string {
  const parts = [ROLE_LABEL[i.role]]
  if (i.max_uses != null) parts.push(`${i.uses}/${i.max_uses} used`)
  else if (i.uses) parts.push(`used ${i.uses}×`)
  if (!isInviteActive(i)) parts.push(i.expires_at && new Date(i.expires_at) < new Date() ? 'expired' : 'used up')
  else if (i.expires_at) parts.push(`expires ${new Date(i.expires_at).toLocaleDateString()}`)
  return parts.join(' · ')
}

export function MembersModal({ detail, onClose, onChanged }: {
  detail: CookbookDetail
  onClose: () => void
  onChanged: () => Promise<void> | void
}) {
  const { user } = useAuth()
  const navigate = useNavigate()
  const { cookbook, role, members } = detail
  const manager = canManage(role)

  const [invites, setInvites] = useState<Invite[] | null>(null)
  const [inviteRole, setInviteRole] = useState<InviteRole>('contributor')
  const [expiryDays, setExpiryDays] = useState(7)
  const [maxUses, setMaxUses] = useState(0)
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)

  const loadInvites = useCallback(async () => {
    if (!manager) return
    try {
      setInvites(await listInvites(cookbook.id))
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }, [manager, cookbook.id])

  useEffect(() => {
    loadInvites()
  }, [loadInvites])

  if (!user) return null
  const userId = user.id

  async function run(key: string, action: () => Promise<void>, done?: string) {
    setBusy(key)
    try {
      await action()
      if (done) toast(done)
      await onChanged()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  async function newInvite() {
    setCreating(true)
    try {
      const invite = await createInvite({
        cookbookId: cookbook.id,
        userId,
        role: inviteRole,
        expiresInDays: expiryDays || null,
        maxUses: maxUses || null,
      })
      await loadInvites()
      await shareLink(inviteUrl(invite.code), cookbook.name)
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setCreating(false)
    }
  }

  const activeInvites = (invites ?? []).filter(isInviteActive)
  const oldInvites = (invites ?? []).filter((i) => !isInviteActive(i))

  return (
    <Modal title={manager ? `Share ${cookbook.name}` : `${cookbook.name} members`} onClose={onClose} wide>
      {manager && (
        <section className="share-section">
          <h3>Invite with a link</h3>
          <p className="muted hint">Anyone with the link can join after signing in. Send it to family by text or email.</p>
          <div className="invite-form">
            <label className="field">
              <span>They can</span>
              <select className="select" value={inviteRole} onChange={(e) => setInviteRole(e.target.value as InviteRole)}>
                {INVITE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]} — {ROLE_HELP[r].toLowerCase()}</option>)}
              </select>
            </label>
            <div className="field-row two">
              <label className="field">
                <span>Link expires</span>
                <select className="select" value={expiryDays} onChange={(e) => setExpiryDays(+e.target.value)}>
                  {EXPIRY.map((x) => <option key={x.days} value={x.days}>{x.label}</option>)}
                </select>
              </label>
              <label className="field">
                <span>Can be used by</span>
                <select className="select" value={maxUses} onChange={(e) => setMaxUses(+e.target.value)}>
                  {USES.map((x) => <option key={x.n} value={x.n}>{x.label}</option>)}
                </select>
              </label>
            </div>
            <button className="btn btn-primary" onClick={newInvite} disabled={creating}>
              {creating ? 'Creating…' : 'Create and share link'}
            </button>
          </div>

          {activeInvites.length > 0 && (
            <ul className="invite-list">
              {activeInvites.map((i) => (
                <li key={i.id}>
                  <span className="invite-desc">
                    <code>/join/{i.code}</code>
                    <span className="muted block">{describeInvite(i)}</span>
                  </span>
                  <span className="row">
                    <button className="btn btn-small" onClick={() => copy(inviteUrl(i.code))}>Copy</button>
                    <button className="btn btn-small btn-danger" disabled={busy === i.id}
                      onClick={() => run(i.id, async () => { await deleteInvite(i.id); await loadInvites() }, 'Link turned off')}>
                      Turn off
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          {oldInvites.length > 0 && (
            <p className="muted hint">
              {oldInvites.length} expired or used-up {oldInvites.length === 1 ? 'link' : 'links'}.{' '}
              <button className="link-btn" onClick={() => run('cleanup', async () => {
                for (const i of oldInvites) await deleteInvite(i.id)
                await loadInvites()
              })}>Clear</button>
            </p>
          )}
        </section>
      )}

      <section className="share-section">
        <h3>Members</h3>
        <ul className="member-list">
          {members.map((m) => {
            const isMe = m.user_id === userId
            const editable = manager && m.role !== 'owner'
            return (
              <li key={m.user_id}>
                <Avatar name={m.card?.display_name ?? ''} url={m.card?.avatar_url} size={36} />
                <span className="member-name">
                  <strong>{m.card?.display_name ?? 'Member'}{isMe && ' (you)'}</strong>
                  {!editable && <span className="muted block">{ROLE_LABEL[m.role]}</span>}
                </span>
                {editable && (
                  <select className="select select-small" value={m.role} disabled={busy === m.user_id}
                    onChange={(e) => run(m.user_id, () => setMemberRole(cookbook.id, m.user_id, e.target.value as InviteRole), 'Role updated')}>
                    {INVITE_ROLES.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}
                  </select>
                )}
                {role === 'owner' && !isMe && (
                  <button className="link-btn" disabled={busy === m.user_id}
                    onClick={() => {
                      const name = m.card?.display_name ?? 'this member'
                      if (!confirm(`Make ${name} the owner? You'll become a co-owner, and only they will be able to delete the cookbook.`)) return
                      run(m.user_id, () => transferOwnership(cookbook.id, m.user_id), `${name} is now the owner`)
                    }}>
                    Make owner
                  </button>
                )}
                {editable && !isMe && (
                  <button className="icon-btn small" aria-label={`Remove ${m.card?.display_name ?? 'member'}`} disabled={busy === m.user_id}
                    onClick={() => {
                      if (!confirm(`Remove ${m.card?.display_name ?? 'this member'} from ${cookbook.name}?`)) return
                      run(m.user_id, () => removeMember(cookbook.id, m.user_id), 'Member removed')
                    }}><Icon name="x" size={14} /></button>
                )}
              </li>
            )
          })}
        </ul>
      </section>

      {role && role !== 'owner' && (
        <section className="share-section">
          <button className="btn btn-danger" onClick={async () => {
            if (!confirm(`Leave ${cookbook.name}? You'll need a new invite to rejoin. Your recipes stay yours.`)) return
            try {
              await removeMember(cookbook.id, userId)
              toast(`You left ${cookbook.name}`)
              navigate('/shared')
              await onChanged()
            } catch (e) {
              toast(e instanceof Error ? e.message : String(e), 'error')
            }
          }}>Leave cookbook</button>
        </section>
      )}
    </Modal>
  )
}

