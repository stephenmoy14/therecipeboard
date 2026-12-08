import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { copyRecipe } from '../lib/recipes'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { MenuItem } from './Menu'
import { Modal } from './Modal'
import { toast } from './Toast'
import { errorMessage } from '../lib/errors'

export function MakeCopyButton({ recipe, owner }: { recipe: RecipeWithPhotos; owner?: ProfileCard }) {
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [copying, setCopying] = useState(false)
  const staysPrivate = recipe.visibility === 'private' || recipe.from_private
  const ownerName = owner?.display_name ?? 'the owner'

  async function copy() {
    setCopying(true)
    try {
      const id = await copyRecipe(recipe)
      toast('Copy made — change it however you like')
      navigate(`/recipes/${id}/edit`)
    } catch (e) {
      toast(errorMessage(e), 'error')
      setCopying(false)
    }
  }

  return (
    <>
      <MenuItem icon="copy" onClick={() => setOpen(true)}>Make a copy</MenuItem>
      {open && (
        <Modal title="Make your own copy" onClose={() => !copying && setOpen(false)}>
          <p>
            You'll get your own copy of <strong>{recipe.title}</strong> to change however you like.
            It will say “Adapted from {recipe.title} by {ownerName}”, and {ownerName}'s version stays as it is.
          </p>
          {staysPrivate && (
            <p className="notice">
              This is a private family recipe, so your copy stays private too. You can still add it to your own cookbooks.
            </p>
          )}
          <div className="modal-actions">
            <button className="btn" onClick={() => setOpen(false)} disabled={copying}>Cancel</button>
            <button className="btn btn-primary" onClick={copy} disabled={copying}>
              {copying ? 'Copying…' : 'Make a copy'}
            </button>
          </div>
        </Modal>
      )}
    </>
  )
}
