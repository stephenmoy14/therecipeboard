import { useEffect, useMemo, useState } from 'react'
import { db } from '../lib/supabase'
import type { CookbookDetail, CookbookLink } from '../lib/cookbooks'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

async function countComments(cookbookId: string): Promise<number> {
  const { count, error } = await db.from('comments').select('id', { count: 'exact', head: true }).eq('cookbook_id', cookbookId)
  if (error) throw error
  return count ?? 0
}

// Making a cookbook public: a public cookbook may only hold public recipes, and
// its comments become public. This lays out exactly what will change first.
export function PublicToggleModal({ detail, userId, onClose, onDone }: {
  detail: CookbookDetail
  userId: string
  onClose: () => void
  onDone: () => Promise<void> | void
}) {
  const { cookbook, links } = detail
  const goingPublic = !cookbook.is_public
  const [comments, setComments] = useState<number | null>(null)
  const [ownChoice, setOwnChoice] = useState<'publish' | 'remove'>('publish')
  const [working, setWorking] = useState(false)

  useEffect(() => {
    if (goingPublic) countComments(cookbook.id).then(setComments).catch(() => setComments(null))
  }, [goingPublic, cookbook.id])

  const plan = useMemo(() => {
    const isPrivate = (l: CookbookLink) => l.recipes?.visibility === 'private'
    const ownPrivate = links.filter((l) => isPrivate(l) && l.recipes!.owner_id === userId)
    return {
      publishable: ownPrivate.filter((l) => !l.recipes!.from_private),
      // Copies of family recipes can never be public, so they have to come out.
      lockedCopies: ownPrivate.filter((l) => l.recipes!.from_private),
      othersPrivate: links.filter((l) => isPrivate(l) && l.recipes!.owner_id !== userId),
      // Links you can't see may be someone's private recipe; they must go too.
      unavailable: links.filter((l) => !l.recipes),
    }
  }, [links, userId])

  const toRemove = [
    ...plan.lockedCopies,
    ...plan.othersPrivate,
    ...plan.unavailable,
    ...(ownChoice === 'remove' ? plan.publishable : []),
  ]
  const toPublish = ownChoice === 'publish' ? plan.publishable : []

  async function apply() {
    setWorking(true)
    try {
      if (goingPublic) {
        if (toRemove.length) {
          const { error } = await db.from('cookbook_recipes').delete().in('id', toRemove.map((l) => l.id))
          if (error) throw error
        }
        if (toPublish.length) {
          const { error } = await db
            .from('recipes')
            .update({ visibility: 'public' })
            .in('id', toPublish.map((l) => l.recipes!.id))
          if (error) throw error
        }
      }
      const { error } = await db.from('cookbooks').update({ is_public: goingPublic }).eq('id', cookbook.id)
      if (error) throw error
      toast(goingPublic ? `${cookbook.name} is now public` : `${cookbook.name} is private again`)
      await onDone()
      onClose()
    } catch (e) {
      toast(errorMessage(e), 'error')
      setWorking(false)
    }
  }

  if (!goingPublic) {
    return (
      <Modal title={`Make ${cookbook.name} private?`} onClose={onClose}>
        <ul className="plan">
          <li>Only members will be able to see it again.</li>
          <li>Its comments become members-only.</li>
          <li>Recipes in it that are public on their own stay public in Explore.</li>
        </ul>
        <div className="modal-actions">
          <button className="btn" onClick={onClose} disabled={working}>Cancel</button>
          <button className="btn btn-primary" onClick={apply} disabled={working}>{working ? 'Saving…' : 'Make private'}</button>
        </div>
      </Modal>
    )
  }

  const names = (list: CookbookLink[]) => list.map((l) => l.recipes?.title ?? 'An unavailable recipe')

  return (
    <Modal title={`Make ${cookbook.name} public?`} onClose={onClose} wide>
      <p>Anyone, even without an account, will be able to see this cookbook and its recipes, and find it in Explore.</p>

      <ul className="plan">
        <li>
          <strong>Comments become public.</strong>{' '}
          {comments === null
            ? 'Comments written in this cookbook will be visible to everyone.'
            : comments === 0
              ? 'There are no comments in it yet; new ones will be public.'
              : `The ${comments} ${comments === 1 ? 'comment' : 'comments'} already written here will be visible to everyone.`}
        </li>
        <li>Visitors see the owner's name and how many members there are, not who the members are.</li>
      </ul>

      {plan.publishable.length > 0 && (
        <div className="plan-block">
          <strong>Your private recipes in this cookbook</strong>
          <p className="muted hint">{names(plan.publishable).join(', ')}</p>
          <label className="radio">
            <input type="radio" checked={ownChoice === 'publish'} onChange={() => setOwnChoice('publish')} />
            Make them public too (they'll also appear in Explore)
          </label>
          <label className="radio">
            <input type="radio" checked={ownChoice === 'remove'} onChange={() => setOwnChoice('remove')} />
            Take them out of this cookbook
          </label>
        </div>
      )}

      {toRemove.length > 0 && (
        <div className="plan-block">
          <strong>Will be taken out of this cookbook</strong>
          <p className="muted hint">
            {names(toRemove).join(', ')}. {plan.othersPrivate.length > 0 && "Other members' private recipes can't be in a public cookbook. "}
            {plan.lockedCopies.length > 0 && 'Copies of family recipes always stay private. '}
            The recipes themselves aren't deleted.
          </p>
        </div>
      )}

      <div className="modal-actions">
        <button className="btn" onClick={onClose} disabled={working}>Cancel</button>
        <button className="btn btn-primary" onClick={apply} disabled={working}>{working ? 'Publishing…' : 'Make public'}</button>
      </div>
    </Modal>
  )
}
