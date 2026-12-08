import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import {
  ingredientsToRows, linesToRows, newRow, parseTags, rowsToIngredients, rowsToSteps, stepsToRows, type Row,
} from '../lib/ingredients'
import { ListEditor } from '../components/ListEditor'
import { DIETS, matchExistingTag } from '../lib/diet'
import { listAllRecipes } from '../lib/recipes'
import { tagCounts } from '../lib/search'
import type { RecipeDraft } from '../lib/importText'
import { galleryHasImported, getRecipe, ownerPhotos, saveRecipe, type GalleryItem } from '../lib/recipes'
import { addRecipeToCookbook } from '../lib/cookbooks'
import { useCookbooks } from '../lib/CookbooksProvider'
import { db } from '../lib/supabase'
import { toast } from '../components/Toast'
import type { RecipePhoto } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { Icon } from '../components/Icon'

const atLeastOne = (rows: Row[]): Row[] => (rows.length ? rows : [newRow()])

function toInt(value: string): number | null {
  const n = parseInt(value, 10)
  return Number.isFinite(n) && n >= 0 ? n : null
}

export function RecipeEditorPage() {
  const { id } = useParams()
  const isNew = !id
  const { user } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading] = useState(!isNew)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [fromPrivate, setFromPrivate] = useState(false)
  const [importedFrom, setImportedFrom] = useState<string | null>(null)

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [sourceName, setSourceName] = useState('')
  const [servings, setServings] = useState('')
  const [prepMin, setPrepMin] = useState('')
  const [cookMin, setCookMin] = useState('')
  const [ingredientRows, setIngredientRows] = useState<Row[]>(() => [newRow()])
  const [stepRows, setStepRows] = useState<Row[]>(() => [newRow()])
  const [tagsText, setTagsText] = useState('')
  const [diet, setDiet] = useState<string[]>([])
  const [knownTags, setKnownTags] = useState<string[]>([])
  const [isPublic, setIsPublic] = useState(false)
  const [gallery, setGallery] = useState<GalleryItem[]>([])
  const [removed, setRemoved] = useState<RecipePhoto[]>([])

  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)
  const location = useLocation()

  // Started from a cookbook's "Add recipes": add it there on save.
  const [searchParams] = useSearchParams()
  const targetCookbook = isNew ? searchParams.get('cookbook') : null
  const targetSection = isNew ? searchParams.get('section') : null
  const { cookbooks, refresh: refreshCookbooks } = useCookbooks()
  const targetCookbookName = cookbooks?.find((c) => c.id === targetCookbook)?.name
  const [targetSectionName, setTargetSectionName] = useState<string | null>(null)
  useEffect(() => {
    if (!targetSection) return
    ;(async () => {
      const { data } = await db.from('cookbook_sections').select('name').eq('id', targetSection).maybeSingle()
      setTargetSectionName((data as { name: string } | null)?.name ?? null)
    })()
  }, [targetSection])

  // Arriving from Import with a filled-in draft.
  useEffect(() => {
    const draft = (location.state as { draft?: RecipeDraft } | null)?.draft
    if (!isNew || !draft) return
    setTitle(draft.title ?? '')
    const credit = draft.source_url ? `Original recipe: ${draft.source_url}` : ''
    setDescription([draft.description, credit].filter(Boolean).join('\n\n'))
    setSourceName(draft.source_name ?? '')
    setServings(draft.servings ? String(draft.servings) : '')
    setPrepMin(draft.prep_min ? String(draft.prep_min) : '')
    setCookMin(draft.cook_min ? String(draft.cook_min) : '')
    setIngredientRows(atLeastOne(linesToRows(draft.ingredients ?? [], true)))
    setStepRows(atLeastOne(linesToRows(draft.steps ?? [], false)))
    setTagsText((draft.tags ?? []).join(', '))
    setImportedFrom(draft.source_url ?? null)
    setGallery((draft.images ?? []).map((file) => ({
      kind: 'new', file, previewUrl: URL.createObjectURL(file), key: crypto.randomUUID(), imported: !!draft.imagesFromWebsite,
    })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isNew, location.key])

  useEffect(() => {
    if (!id || !user) return
    getRecipe(id)
      .then((r) => {
        if (!r) return setLoadError('Recipe not found.')
        if (r.owner_id !== user.id) return setLoadError('Only the owner can edit this recipe.')
        setTitle(r.title)
        setDescription(r.description ?? '')
        setSourceName(r.source_name ?? '')
        setServings(r.servings?.toString() ?? '')
        setPrepMin(r.prep_min?.toString() ?? '')
        setCookMin(r.cook_min?.toString() ?? '')
        setIngredientRows(atLeastOne(ingredientsToRows(r.ingredients ?? [])))
        setStepRows(atLeastOne(stepsToRows(r.steps ?? [])))
        setTagsText(r.tags.join(', '))
        setDiet(r.diet ?? [])
        setIsPublic(r.visibility === 'public')
        setFromPrivate(r.from_private)
        setImportedFrom(r.imported_from)
        setGallery(ownerPhotos(r).map((photo) => ({ kind: 'saved', photo })))
      })
      .catch((e: Error) => setLoadError(e.message))
      .finally(() => setLoading(false))
  }, [id, user])

  useEffect(() => {
    if (!user) return
    listAllRecipes(user.id)
      .then((list) => setKnownTags(tagCounts(list).map(([t]) => t)))
      .catch(() => setKnownTags([]))
  }, [user])

  // Free preview images when leaving the page.
  const galleryRef = useRef(gallery)
  galleryRef.current = gallery
  useEffect(
    () => () => {
      for (const g of galleryRef.current) if (g.kind === 'new') URL.revokeObjectURL(g.previewUrl)
    },
    [],
  )

  const savedThumbs = useSignedUrls(
    gallery.map((g) => (g.kind === 'saved' ? (g.photo.thumb_path ?? g.photo.storage_path) : null)),
  )

  function addFiles(files: FileList | null) {
    if (!files) return
    const added: GalleryItem[] = [...files]
      .filter((f) => f.type.startsWith('image/'))
      .map((file) => ({ kind: 'new', file, previewUrl: URL.createObjectURL(file), key: crypto.randomUUID() }))
    setGallery((g) => [...g, ...added])
    if (fileInput.current) fileInput.current.value = ''
  }

  function removeAt(index: number) {
    const item = gallery[index]
    if (item.kind === 'saved') setRemoved((r) => [...r, item.photo])
    else URL.revokeObjectURL(item.previewUrl)
    setGallery((g) => g.filter((_, i) => i !== index))
  }

  function move(index: number, delta: number) {
    const target = index + delta
    if (target < 0 || target >= gallery.length) return
    setGallery((g) => {
      const next = [...g]
      ;[next[index], next[target]] = [next[target], next[index]]
      return next
    })
  }

  async function submit(e: FormEvent) {
    e.preventDefault()
    if (!user) return
    if (!title.trim()) return setError('Give the recipe a title.')
    setSaving(true)
    setError(null)
    try {
      const recipeId = await saveRecipe({
        recipeId: id ?? null,
        ownerId: user.id,
        input: {
          title: title.trim(),
          description: description.trim() || null,
          source_name: sourceName.trim() || null,
          servings: toInt(servings) || null,
          prep_min: toInt(prepMin),
          cook_min: toInt(cookMin),
          ingredients: rowsToIngredients(ingredientRows),
          steps: rowsToSteps(stepRows),
          tags: [...new Set(parseTags(tagsText).map((t) => matchExistingTag(t, knownTags)))],
          diet,
          visibility: isPublic && !fromPrivate && !hasImportedPhotos ? 'public' : 'private',
        },
        gallery,
        removed,
        importedFrom,
        onProgress: setProgress,
      })
      if (targetCookbook) {
        try {
          await addRecipeToCookbook(targetCookbook, recipeId, user.id, targetSection)
          refreshCookbooks()
          toast(`Saved and added to ${targetCookbookName ?? 'the cookbook'}`)
          navigate(`/cookbooks/${targetCookbook}`)
          return
        } catch (addError) {
          // The recipe is saved either way; say why it wasn't added.
          toast(`Saved, but not added to the cookbook: ${addError instanceof Error ? addError.message : String(addError)}`, 'error')
        }
      }
      navigate(`/recipes/${recipeId}`)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setSaving(false)
      setProgress(null)
    }
  }

  // Tags already in use (yours and shared), most used first; offered as you type.
  const currentTags = parseTags(tagsText)
  const typing = (tagsText.split(',').pop() ?? '').trim().toLowerCase()
  const tagSuggestions = knownTags
    .filter((t) => !currentTags.includes(t) && (!typing || t.startsWith(typing)))
    .slice(0, 8)
  function addTag(tag: string) {
    const parts = tagsText.split(',').map((p) => p.trim()).filter(Boolean)
    if (typing && !currentTags.slice(0, -1).includes(typing) && tag.startsWith(typing)) parts.pop()
    setTagsText([...parts, tag].join(', ') + ', ')
  }

  const hasImportedPhotos = galleryHasImported(gallery)
  let importedSite = ''
  try { importedSite = importedFrom ? new URL(importedFrom).hostname.replace(/^www\./, '') : '' } catch { /* not a URL */ }

  if (loading) return <p className="muted page">Loading…</p>
  if (loadError) return <section className="page"><p className="error">{loadError}</p></section>

  return (
    <section className="page editor">
      <div className="page-header">
        <h1>{isNew ? 'New recipe' : 'Edit recipe'}</h1>
      </div>
      {targetCookbook && (
        <p className="notice">
          This recipe will be added to <strong>{targetCookbookName ?? 'your cookbook'}</strong>
          {targetSectionName && <> › <strong>{targetSectionName}</strong></>} when you save it.
        </p>
      )}


      <form onSubmit={submit} className="stack">
        <label className="field">
          <span>Title</span>
          <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} required
            placeholder="Grandma's apple pie" />
        </label>

        <label className="field">
          <span>Story or description</span>
          <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)}
            placeholder="Where it came from, when you make it, what makes it special" />
        </label>

        <div className="field-row">
          <label className="field">
            <span>From</span>
            <input value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="Grandma" />
          </label>
          <label className="field small">
            <span>Servings</span>
            <input inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} placeholder="8" />
          </label>
          <label className="field small">
            <span>Prep (min)</span>
            <input inputMode="numeric" value={prepMin} onChange={(e) => setPrepMin(e.target.value)} placeholder="20" />
          </label>
          <label className="field small">
            <span>Cook (min)</span>
            <input inputMode="numeric" value={cookMin} onChange={(e) => setCookMin(e.target.value)} placeholder="45" />
          </label>
        </div>

        <div className="field">
          <span>Photos</span>
          <div className="photo-strip">
            {gallery.map((item, i) => {
              const src = item.kind === 'new'
                ? item.previewUrl
                : savedThumbs[item.photo.thumb_path ?? item.photo.storage_path]
              return (
                <div key={item.kind === 'new' ? item.key : item.photo.id} className="photo-tile">
                  {src ? <img src={src} alt="" /> : <span className="photo-tile-empty" />}
                  {i === 0 && <span className="badge badge-on-photo">Cover</span>}
                  {(item.kind === 'new' ? item.imported : item.photo.imported) && (
                    <span className="badge badge-on-photo badge-bottom" title="From another website; stays private">From website</span>
                  )}
                  <div className="photo-tile-actions">
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move left">←</button>
                    <button type="button" onClick={() => removeAt(i)} aria-label="Remove photo"><Icon name="x" size={14} /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === gallery.length - 1} aria-label="Move right">→</button>
                  </div>
                </div>
              )
            })}
            <button type="button" className="photo-add" onClick={() => fileInput.current?.click()}>
              + Add photos
            </button>
          </div>
          <input ref={fileInput} type="file" accept="image/*" multiple hidden onChange={(e) => addFiles(e.target.files)} />
          <span className="hint">The first photo is the cover. Photos are resized before upload.</span>
        </div>

        <div className="field">
          <span>Ingredients</span>
          <ListEditor rows={ingredientRows} onChange={setIngredientRows} itemLabel="ingredient" allowSections
            placeholder="2 1/2 cups flour" />
          <span className="hint">
            One ingredient per row; press Enter for the next. Use “Add section” for parts like Crust and Filling.
            You can paste a whole list into a row.
          </span>
        </div>

        <div className="field">
          <span>Steps</span>
          <ListEditor rows={stepRows} onChange={setStepRows} itemLabel="step" numbered multiline
            placeholder="Heat the oven to 425°F." />
          <span className="hint">One step per row; press Enter for the next (Shift+Enter for a new line within a step).</span>
        </div>

        <div className="field">
          <span>Diet</span>
          <div className="chip-row" role="group" aria-label="Diet labels">
            {DIETS.map((d) => {
              const on = diet.includes(d.key)
              return (
                <button key={d.key} type="button" className={`chip ${on ? 'active' : ''}`} aria-pressed={on}
                  onClick={() => setDiet((cur) => (on ? cur.filter((x) => x !== d.key) : [...cur, d.key]))}>
                  {d.label}
                </button>
              )
            })}
          </div>
          <span className="hint">Only tick what's true for the whole recipe. People with allergies should still check the ingredients.</span>
        </div>

        <label className="field">
          <span>Tags</span>
          <input value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="dessert, thanksgiving, pie" />
          {tagSuggestions.length > 0 && (
            <span className="chip-row tag-suggestions">
              <span className="hint">Your tags:</span>
              {tagSuggestions.map((t) => (
                <button key={t} type="button" className="chip chip-small" onClick={() => addTag(t)}>{t}</button>
              ))}
            </span>
          )}
          <span className="hint">Separate with commas. Picking an existing tag keeps your list tidy.</span>
        </label>

        <label className={`toggle ${fromPrivate || hasImportedPhotos ? 'disabled' : ''}`}>
          <input type="checkbox" checked={isPublic && !fromPrivate && !hasImportedPhotos} disabled={fromPrivate || hasImportedPhotos}
            onChange={(e) => setIsPublic(e.target.checked)} />
          <span>
            <strong>Public</strong>
            <span className="muted block">
              {fromPrivate
                ? 'This is a copy of a private family recipe, so it stays private.'
                : hasImportedPhotos
                  ? `Photos marked “From website” belong to ${importedSite || 'that site'}. Remove them (and add your own) to make this public.`
                  : isPublic
                    ? 'Anyone can find this recipe in Explore.'
                    : 'Only you, and members of cookbooks you add it to, can see it.'}
            </span>
          </span>
        </label>
        {importedFrom && isPublic && !hasImportedPhotos && !fromPrivate && (
          <p className="notice">
            This recipe was imported from {importedSite || 'another website'}. Before sharing it publicly, rewrite the
            story and steps in your own words — the ingredient list is fine to keep.
          </p>
        )}

        {error && <p className="error">{error}</p>}

        <div className="row">
          <button className="btn btn-primary" disabled={saving}>
            {saving ? (progress ?? 'Saving…') : isNew ? 'Save recipe' : 'Save changes'}
          </button>
          <Link to={targetCookbook ? `/cookbooks/${targetCookbook}` : isNew ? '/' : `/recipes/${id}`} className="btn">Cancel</Link>
        </div>
      </form>
    </section>
  )
}
