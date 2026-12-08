import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import {
  addRecipeToCookbook, canAddRecipe, canContribute, cookbookIdsForRecipe, removeRecipeFromCookbook, ROLE_LABEL,
} from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import type { Recipe } from '../lib/types'
import { IconButton } from './Menu'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

export function AddToCookbookButton({ recipe }: { recipe: Recipe }) {
  const { user } = useAuth()
  const { cookbooks, refresh } = useCookbooks()
  const [open, setOpen] = useState(false)
  const [inCookbooks, setInCookbooks] = useState<Set<string> | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    cookbookIdsForRecipe(recipe.id)
      .then(setInCookbooks)
      .catch((e: Error) => toast(e.message, 'error'))
  }, [open, recipe.id])

  if (!user) return null
  const allowed = canAddRecipe(recipe, user.id)
  const targets = (cookbooks ?? []).filter((c) => canContribute(c.role))

  async function toggle(cookbookId: string, name: string) {
    if (!user || !inCookbooks) return
    setBusy(cookbookId)
    try {
      if (inCookbooks.has(cookbookId)) {
        await removeRecipeFromCookbook(cookbookId, recipe.id)
        toast(`Removed from ${name}`)
      } else {
        await addRecipeToCookbook(cookbookId, recipe.id, user.id)
        toast(`Added to ${name}`)
      }
      setInCookbooks(await cookbookIdsForRecipe(recipe.id))
      refresh()
    } catch (e) {
      toast(errorMessage(e), 'error')
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <IconButton icon="bookPlus" compact onClick={() => setOpen(true)}>Add to cookbook</IconButton>
      {open && (
        <Modal title="Add to cookbook" onClose={() => setOpen(false)}>
          {!allowed ? (
            <p className="muted">
              This is someone else's private recipe, so it can only live in the cookbooks it was shared in.
              Make a copy to get your own version you can add anywhere.
            </p>
          ) : targets.length === 0 ? (
            <div className="stack">
              <p className="muted">You don't have any cookbooks yet.</p>
              <Link to="/cookbooks/new" className="btn btn-primary">Create a cookbook</Link>
            </div>
          ) : !inCookbooks ? (
            <p className="muted">Loading…</p>
          ) : (
            <ul className="picker">
              {targets.map((c) => {
                const blockedByPublic = c.is_public && recipe.visibility !== 'public'
                return (
                  <li key={c.id}>
                    <label className={blockedByPublic ? 'disabled' : ''}>
                      <input type="checkbox" checked={inCookbooks.has(c.id)}
                        disabled={busy === c.id || (blockedByPublic && !inCookbooks.has(c.id))}
                        onChange={() => toggle(c.id, c.name)} />
                      <span className="picker-text">
                        <strong>{c.name}</strong>
                        <span className="muted block">
                          {blockedByPublic
                            ? 'Public cookbook — only public recipes'
                            : c.role === 'owner' ? `${c.recipe_count} recipes` : ROLE_LABEL[c.role]}
                        </span>
                      </span>
                    </label>
                  </li>
                )
              })}
            </ul>
          )}
        </Modal>
      )}
    </>
  )
}
