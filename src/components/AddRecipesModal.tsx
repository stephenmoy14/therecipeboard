import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { addRecipeToCookbook, canAddRecipe, type Cookbook, type Section } from '../lib/cookbooks'
import { listAllRecipes } from '../lib/recipes'
import { matchesQuery, sortRecipes } from '../lib/search'
import type { RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { coverThumbPath } from './RecipeCard'
import { Modal } from './Modal'
import { Icon } from './Icon'
import { errorMessage } from '../lib/errors'

// Pick recipes to add to a cookbook. Recipes you can't add (someone else's
// private recipe) are listed but disabled, with the reason.
export function AddRecipesModal({ cookbook, existing, onClose, onAdded, sections = [], initialSectionId = null }: {
  cookbook: Cookbook
  existing: Set<string>
  onClose: () => void
  onAdded: () => void
  sections?: Section[]
  initialSectionId?: string | null
}) {
  const { user } = useAuth()
  const [recipes, setRecipes] = useState<RecipeWithPhotos[] | null>(null)
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sectionId, setSectionId] = useState<string | null>(initialSectionId)
  // Brand-new recipes come back here after saving (see RecipeEditorPage).
  const target = new URLSearchParams({ cookbook: cookbook.id, ...(sectionId ? { section: sectionId } : {}) }).toString()

  useEffect(() => {
    if (!user) return
    listAllRecipes(user.id)
      .then((list) => setRecipes(sortRecipes(list, 'az')))
      .catch((e: Error) => setError(e.message))
  }, [user])

  const candidates = useMemo(
    () => (recipes ?? []).filter((r) => !existing.has(r.id) && matchesQuery(r, query)),
    [recipes, existing, query],
  )
  const urls = useSignedUrls(candidates.map(coverThumbPath))

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function add() {
    if (!user) return
    setSaving(true)
    setError(null)
    try {
      for (const id of selected) await addRecipeToCookbook(cookbook.id, id, user.id, sectionId)
      onAdded()
      onClose()
    } catch (e) {
      setError(errorMessage(e))
      setSaving(false)
    }
  }

  return (
    <Modal title={`Add recipes to ${cookbook.name}`} onClose={onClose} wide>
      {sections.length > 0 && (
        <label className="field">
          <span>Section</span>
          <select className="select" value={sectionId ?? ''} onChange={(e) => setSectionId(e.target.value || null)}>
            {sections.map((sec) => <option key={sec.id} value={sec.id}>{sec.name}</option>)}
            <option value="">Other</option>
          </select>
        </label>
      )}

      <div className="add-new">
        <strong>A new recipe</strong>
        <div className="row wrap">
          <Link to={`/recipes/new?${target}`} className="btn btn-primary btn-small"><Icon name="edit" /><span>Write a new recipe</span></Link>
          <Link to={`/recipes/import?tab=scan&${target}`} className="btn btn-small"><Icon name="camera" /><span>From photo or screenshot</span></Link>
          <Link to={`/recipes/import?tab=link&${target}`} className="btn btn-small"><Icon name="link" /><span>From a link or text</span></Link>
        </div>
        <span className="hint">It's added to this cookbook when you save it.</span>
      </div>

      <strong className="add-existing-title">Or pick recipes you already have</strong>
      <input type="search" className="search full" placeholder="Search your recipes…" value={query}
        onChange={(e) => setQuery(e.target.value)} />

      {!recipes && !error && <p className="muted">Loading…</p>}
      {recipes && candidates.length === 0 && (
        <p className="muted">{recipes.length ? 'Everything that matches is already in this cookbook.' : 'You have no recipes yet.'}</p>
      )}

      <ul className="picker">
        {candidates.map((r) => {
          const allowed = !!user && canAddRecipe(r, user.id, cookbook)
          const path = coverThumbPath(r)
          return (
            <li key={r.id}>
              <label className={allowed ? '' : 'disabled'}>
                <input type="checkbox" disabled={!allowed} checked={selected.has(r.id)} onChange={() => toggle(r.id)} />
                <span className="picker-thumb">{path && urls[path] && <img src={urls[path]} alt="" />}</span>
                <span className="picker-text">
                  <strong>{r.title}</strong>
                  {!allowed && (
                    <span className="muted block">
                      {cookbook.is_public && r.owner_id === user?.id
                        ? 'Private — make it public to add it to a public cookbook'
                        : "Someone else's private recipe — make a copy to add it"}
                    </span>
                  )}
                </span>
              </label>
            </li>
          )
        })}
      </ul>

      {error && <p className="error">{error}</p>}
      <div className="modal-actions">
        <button className="btn" onClick={onClose}>Cancel</button>
        <button className="btn btn-primary" disabled={!selected.size || saving} onClick={add}>
          {saving ? 'Adding…' : selected.size ? `Add ${selected.size} ${selected.size === 1 ? 'recipe' : 'recipes'}` : 'Add'}
        </button>
      </div>
    </Modal>
  )
}
