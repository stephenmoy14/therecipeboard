import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { removePhotoFiles } from '../lib/photos'
import { db } from '../lib/supabase'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

type PlanRow = { recipe_id: string; title: string; keep: boolean }

// Delete your account. Shows exactly what goes and what stays first.
export function DeleteAccount() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [plan, setPlan] = useState<PlanRow[] | null>(null)
  const [confirmText, setConfirmText] = useState('')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (!open) return
    ;(async () => {
      const { data, error } = await db.rpc('account_deletion_plan')
      if (error) throw error
      setPlan((data ?? []) as PlanRow[])
    })().catch((e: Error) => toast(e.message, 'error'))
  }, [open])

  if (!user) return null
  const userId = user.id
  const going = (plan ?? []).filter((p) => !p.keep)
  const staying = (plan ?? []).filter((p) => p.keep)

  async function run() {
    setWorking(true)
    try {
      // 1. Photo files (storage can't be cleaned from the database):
      //    every photo on recipes that will be deleted, and your "I made this"
      //    photos on other people's recipes.
      const paths: (string | null)[] = []
      if (going.length) {
        const { data, error } = await db
          .from('recipe_photos')
          .select('storage_path, thumb_path')
          .in('recipe_id', going.map((p) => p.recipe_id))
        if (error) throw error
        for (const p of (data ?? []) as { storage_path: string; thumb_path: string | null }[]) paths.push(p.storage_path, p.thumb_path)
      }
      const mine = await db.from('recipe_photos').select('storage_path, thumb_path').eq('uploaded_by', userId).eq('kind', 'made_this')
      if (mine.error) throw mine.error
      for (const p of (mine.data ?? []) as { storage_path: string; thumb_path: string | null }[]) paths.push(p.storage_path, p.thumb_path)
      await removePhotoFiles(paths)

      // 2. Everything else, in one database transaction.
      const { error } = await db.rpc('delete_my_account')
      if (error) throw error

      await signOut()
      toast('Your account was deleted')
      navigate('/', { replace: true })
    } catch (e) {
      toast(errorMessage(e), 'error')
      setWorking(false)
    }
  }

  return (
    <section className="danger-zone">
      <h2>Delete account</h2>
      <p className="muted">Removes your profile and your recipes. Recipes you've shared with family can stay with them.</p>
      <button className="btn btn-danger" onClick={() => setOpen(true)}>Delete my account…</button>

      {open && (
        <Modal title="Delete your account?" onClose={() => !working && setOpen(false)} wide>
          {!plan ? (
            <p className="muted">Checking what you have…</p>
          ) : (
            <>
              <ul className="plan">
                <li>Your name, photo and bio are removed. Anywhere you appear, you'll show as “Former member”.</li>
                <li>Cookbooks you share are handed to another member (a co-owner first). Cookbooks only you use are deleted.</li>
                <li>Your likes, saves, meal plan and “I made this” photos are deleted. Your comments stay, shown as by “Former member”.</li>
              </ul>
              {going.length > 0 && (
                <div className="plan-block">
                  <strong>Deleted ({going.length})</strong>
                  <p className="muted hint">{going.map((p) => p.title).join(', ')}</p>
                </div>
              )}
              {staying.length > 0 && (
                <div className="plan-block">
                  <strong>Stays in shared family cookbooks ({staying.length})</strong>
                  <p className="muted hint">
                    {staying.map((p) => p.title).join(', ')}. To delete one of these too, delete it from its page first.
                  </p>
                </div>
              )}
              <p className="muted hint">
                If you sign in again later, you'll start a fresh profile, and the recipes that stayed will be yours again.
              </p>
              <label className="field">
                <span>Type DELETE to confirm</span>
                <input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} autoComplete="off" />
              </label>
              <div className="modal-actions">
                <button className="btn" onClick={() => setOpen(false)} disabled={working}>Cancel</button>
                <button className="btn btn-danger" onClick={run} disabled={working || confirmText.trim().toUpperCase() !== 'DELETE'}>
                  {working ? 'Deleting…' : 'Delete my account'}
                </button>
              </div>
            </>
          )}
        </Modal>
      )}
    </section>
  )
}
