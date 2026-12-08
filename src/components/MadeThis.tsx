import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthProvider'
import { removePhotoFiles, uploadRecipePhoto } from '../lib/photos'
import { getProfileCards } from '../lib/recipes'
import { db } from '../lib/supabase'
import type { ProfileCard, RecipePhoto, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { Avatar } from './Avatar'
import { Modal } from './Modal'
import { ReportButton } from './ReportButton'
import { toast } from './Toast'
import { Icon } from './Icon'

// "I made this": photos from anyone who can see the recipe, shown apart from
// the owner's gallery. Uploader or recipe owner can delete.
export function MadeThis({ recipe, onChanged }: { recipe: RecipeWithPhotos; onChanged: () => void }) {
  const { user } = useAuth()
  const input = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [viewing, setViewing] = useState<RecipePhoto | null>(null)

  const photos = (recipe.recipe_photos ?? [])
    .filter((p) => p.kind === 'made_this')
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
  const uploaderKey = photos.map((p) => p.uploaded_by).join('|')

  useEffect(() => {
    if (uploaderKey) getProfileCards(uploaderKey.split('|')).then(setPeople).catch(() => {})
  }, [uploaderKey])

  const urls = useSignedUrls([...photos.map((p) => p.thumb_path ?? p.storage_path), viewing?.storage_path])

  if (!photos.length && !user) return null

  async function upload(files: FileList | null) {
    if (!files?.length || !user) return
    setUploading(true)
    try {
      for (const file of [...files].filter((f) => f.type.startsWith('image/'))) {
        const paths = await uploadRecipePhoto(recipe.id, file, user.id)
        const { error } = await db
          .from('recipe_photos')
          .insert({ recipe_id: recipe.id, ...paths, kind: 'made_this', uploaded_by: user.id })
        if (error) {
          await removePhotoFiles([paths.storage_path, paths.thumb_path])
          throw error
        }
      }
      toast('Thanks for sharing how it turned out!')
      onChanged()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    } finally {
      setUploading(false)
      if (input.current) input.current.value = ''
    }
  }

  async function remove(photo: RecipePhoto) {
    if (!confirm('Delete this photo?')) return
    try {
      await removePhotoFiles([photo.storage_path, photo.thumb_path])
      const { error } = await db.from('recipe_photos').delete().eq('id', photo.id)
      if (error) throw error
      setViewing(null)
      onChanged()
    } catch (e) {
      toast(e instanceof Error ? e.message : String(e), 'error')
    }
  }

  const canDelete = (p: RecipePhoto) => !!user && (p.uploaded_by === user.id || recipe.owner_id === user.id)

  return (
    <section className="made-this">
      <div className="made-this-head">
        <h2>Made it</h2>
        {user && (
          <>
            <button className="btn" onClick={() => input.current?.click()} disabled={uploading}>
              <Icon name="camera" /><span>{uploading ? 'Uploading…' : 'I made this'}</span>
            </button>
            <input ref={input} type="file" accept="image/*" multiple hidden onChange={(e) => upload(e.target.files)} />
          </>
        )}
      </div>
      {photos.length === 0 ? (
        <p className="muted">Made this recipe? Share a photo of how yours turned out.</p>
      ) : (
        <div className="made-grid">
          {photos.map((p) => {
            const src = urls[p.thumb_path ?? p.storage_path]
            const who = people[p.uploaded_by]
            return (
              <button key={p.id} className="made-tile" onClick={() => setViewing(p)} aria-label={`Photo by ${who?.display_name ?? 'someone'}`}>
                {src && <img src={src} alt="" loading="lazy" />}
                <span className="made-by"><Avatar name={who?.display_name ?? ''} url={who?.avatar_url} size={20} /></span>
              </button>
            )
          })}
        </div>
      )}
      {viewing && (
        <Modal title={`Made by ${people[viewing.uploaded_by]?.display_name ?? 'someone'}`} onClose={() => setViewing(null)} wide>
          {urls[viewing.storage_path] && <img className="made-full" src={urls[viewing.storage_path]} alt="" />}
          <p className="muted hint">{new Date(viewing.created_at).toLocaleDateString()}</p>
          <div className="modal-actions">
            {user && viewing.uploaded_by !== user.id && <ReportButton type="photo" id={viewing.id} variant="button" />}
            {canDelete(viewing) && <button className="btn btn-danger" onClick={() => remove(viewing)}>Delete photo</button>}
          </div>
        </Modal>
      )}
    </section>
  )
}
