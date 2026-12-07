import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { AddToCookbookButton } from '../components/AddToCookbookButton'
import { AddToPlanButton } from '../components/AddToPlan'
import { Avatar } from '../components/Avatar'
import { Comments } from '../components/Comments'
import { LikeSaveButtons } from '../components/LikeSaveButtons'
import { MadeThis } from '../components/MadeThis'
import { MakeCopyButton } from '../components/MakeCopyButton'
import { AddToGroceries } from '../components/AddToGroceries'
import { DIET_LABEL } from '../lib/diet'
import { Icon } from '../components/Icon'
import { Menu, MenuItem, MenuLink } from '../components/Menu'
import { ReportButton } from '../components/ReportButton'
import { toast } from '../components/Toast'
import { adminUnpublish, useIsAdmin } from '../lib/moderation'
import { SignInPrompt } from '../components/PublicLayout'
import { displayIngredient, displayStep, loadUnitSystem, saveUnitSystem, type UnitSystem } from '../lib/units'
import { deleteRecipe, formatMinutes, getProfileCards, getRecipe, ownerPhotos, totalMinutes } from '../lib/recipes'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'

const MULTIPLIERS = [0.5, 1, 2, 3]

export function RecipePage() {
  const { id } = useParams()
  const { user } = useAuth()
  const navigate = useNavigate()

  const [recipe, setRecipe] = useState<RecipeWithPhotos | null | undefined>(undefined)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [error, setError] = useState<string | null>(null)
  const [servings, setServings] = useState<number | null>(null)
  const [multiplier, setMultiplier] = useState(1)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const [activePhoto, setActivePhoto] = useState(0)
  const [units, setUnits] = useState<UnitSystem>(loadUnitSystem)
  const isAdmin = useIsAdmin()

  async function reloadPhotos() {
    if (!id) return
    const r = await getRecipe(id)
    if (r) setRecipe(r)
  }

  useEffect(() => {
    if (!id) return
    setRecipe(undefined)
    getRecipe(id)
      .then(async (r) => {
        setRecipe(r)
        if (!r) return
        setServings(r.servings)
        setMultiplier(1)
        setChecked(new Set())
        setActivePhoto(0)
        setPeople(await getProfileCards([r.owner_id, r.original_author_id ?? '']))
      })
      .catch((e: Error) => setError(e.message))
  }, [id])

  const photos = recipe ? ownerPhotos(recipe) : []
  const urls = useSignedUrls(photos.flatMap((p) => [p.storage_path, p.thumb_path]))

  if (error) return <section className="page"><p className="error">{error}</p></section>
  if (recipe === undefined) return <p className="muted page">Loading…</p>
  if (recipe === null) {
    return (
      <section className="page">
        <h1>Recipe not available</h1>
        <p className="muted">It may have been deleted or made private.</p>
        <Link to={user ? '/' : '/explore'} className="btn">{user ? 'Back to recipes' : 'Browse public recipes'}</Link>
      </section>
    )
  }

  const isOwner = user?.id === recipe.owner_id
  const owner = people[recipe.owner_id]
  const originalAuthor = recipe.original_author_id ? people[recipe.original_author_id] : undefined
  const factor = recipe.servings && servings ? servings / recipe.servings : multiplier
  const hero = photos[activePhoto] ?? photos[0]

  async function onDelete() {
    if (!recipe) return
    if (!confirm(`Delete "${recipe.title}"? This can't be undone.`)) return
    try {
      await deleteRecipe(recipe)
      navigate('/')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
  }

  function toggle(i: number) {
    setChecked((prev) => {
      const next = new Set(prev)
      if (next.has(i)) next.delete(i)
      else next.add(i)
      return next
    })
  }

  let lastGroup: string | null = null

  return (
    <article className="page recipe">
      {hero && (
        <div className="recipe-hero">
          {urls[hero.storage_path] && <img src={urls[hero.storage_path]} alt="" />}
        </div>
      )}
      {photos.length > 1 && (
        <div className="recipe-thumbs">
          {photos.map((p, i) => (
            <button key={p.id} className={i === activePhoto ? 'active' : ''} onClick={() => setActivePhoto(i)}
              aria-label={`Show photo ${i + 1}`}>
              {urls[p.thumb_path ?? p.storage_path] && <img src={urls[p.thumb_path ?? p.storage_path]} alt="" />}
            </button>
          ))}
        </div>
      )}

      <header className="recipe-header">
        <h1>{recipe.title}</h1>
        <div className="recipe-byline">
          {owner && (
            <span className="row">
              <Avatar name={owner.display_name} url={owner.avatar_url} size={24} />
              {owner.has_profile_page
                ? <Link to={`/people/${recipe.owner_id}`} className="link">by {owner.display_name}</Link>
                : <span>by {owner.display_name}</span>}
            </span>
          )}
          {recipe.source_name && <span className="muted">· from {recipe.source_name}</span>}
          <span className="badge">{recipe.visibility === 'public' ? 'Public' : 'Private'}</span>
        </div>
        {recipe.original_author_id && (
          <p className="muted adapted">
            Adapted from{' '}
            {recipe.forked_from_id ? <Link to={`/recipes/${recipe.forked_from_id}`}>the original</Link> : 'a recipe'}
            {originalAuthor && (
              <> by {originalAuthor.has_profile_page
                ? <Link to={`/people/${recipe.original_author_id}`}>{originalAuthor.display_name}</Link>
                : originalAuthor.display_name}</>
            )}
            {recipe.from_private && isOwner && <> · stays private because the original is a family recipe</>}
          </p>
        )}
        <div className="recipe-meta">
          {recipe.prep_min ? <span><strong>Prep</strong> {formatMinutes(recipe.prep_min)}</span> : null}
          {recipe.cook_min ? <span><strong>Cook</strong> {formatMinutes(recipe.cook_min)}</span> : null}
          {totalMinutes(recipe) && recipe.prep_min && recipe.cook_min
            ? <span><strong>Total</strong> {formatMinutes(totalMinutes(recipe))}</span> : null}
          {recipe.tags.map((t) => <span key={t} className="tag">{t}</span>)}
          {(recipe.diet ?? []).map((d) => <span key={d} className="diet-badge" title="Diet label set by the person who added the recipe">{DIET_LABEL[d] ?? d}</span>)}
        </div>
        <div className="recipe-actions">
          {recipe.steps.length > 0 && (
            <Link to={`/recipes/${recipe.id}/cook${factor !== 1 ? `?x=${factor}` : ''}`} className="btn btn-primary">
              <Icon name="cook" />
              <span>Cook mode</span>
            </Link>
          )}
          {isOwner && (
            <Link to={`/recipes/${recipe.id}/edit`} className="btn btn-compact" title="Edit" aria-label="Edit">
              <Icon name="edit" />
              <span className="btn-label">Edit</span>
            </Link>
          )}
          <LikeSaveButtons recipe={recipe} />
          <AddToCookbookButton recipe={recipe} />
          <AddToPlanButton recipe={recipe} />
          {!user && <SignInPrompt>Sign in to save or make a copy</SignInPrompt>}
          <Menu>
            <AddToGroceries recipe={recipe} factor={factor} />
            <MenuLink icon="print" to={`/recipes/${recipe.id}/print`}>Print or save as PDF</MenuLink>
            {user && !isOwner && <MakeCopyButton recipe={recipe} owner={owner} />}
            {isOwner && <MenuLink icon="history" to={`/recipes/${recipe.id}/history`}>Version history</MenuLink>}
            {user && !isOwner && recipe.visibility === 'public' && <ReportButton type="recipe" id={recipe.id} variant="menu" />}
            {isAdmin && !isOwner && recipe.visibility === 'public' && (
              <MenuItem icon="shield" danger onClick={async () => {
                if (!confirm('Make this recipe private? The owner keeps it.')) return
                try {
                  await adminUnpublish('recipe', recipe.id)
                  toast('Made private')
                  navigate('/admin')
                } catch (e) {
                  toast(e instanceof Error ? e.message : String(e), 'error')
                }
              }}>Make private (admin)</MenuItem>
            )}
            {isOwner && <MenuItem icon="trash" danger onClick={onDelete}>Delete recipe</MenuItem>}
          </Menu>
        </div>
      </header>

      {recipe.description && <p className="recipe-story">{recipe.description}</p>}

      <div className="recipe-columns">
        <section className="ingredients">
          <div className="ingredients-head">
            <h2>Ingredients</h2>
            {recipe.servings ? (
              <div className="stepper" aria-label="Servings">
                <button onClick={() => setServings((s) => Math.max(1, (s ?? 1) - 1))} aria-label="Fewer servings">−</button>
                <span>{servings} {servings === 1 ? 'serving' : 'servings'}</span>
                <button onClick={() => setServings((s) => (s ?? 0) + 1)} aria-label="More servings">+</button>
              </div>
            ) : (
              <div className="segmented" aria-label="Scale recipe">
                {MULTIPLIERS.map((m) => (
                  <button key={m} className={m === multiplier ? 'active' : ''} onClick={() => setMultiplier(m)}>
                    {m === 0.5 ? '½' : m}×
                  </button>
                ))}
              </div>
            )}
            <div className="segmented segmented-small" aria-label="Units">
              {(['original', 'us', 'metric'] as UnitSystem[]).map((u) => (
                <button key={u} className={u === units ? 'active' : ''} aria-pressed={u === units}
                  title={u === 'original' ? 'Show amounts as written' : u === 'us' ? 'Cups, ounces, °F' : 'Grams, millilitres, °C'}
                  onClick={() => { setUnits(u); saveUnitSystem(u) }}>
                  {u === 'original' ? 'As written' : u === 'us' ? 'US' : 'Metric'}
                </button>
              ))}
            </div>
          </div>
          {recipe.ingredients.length === 0 && <p className="muted">No ingredients listed.</p>}
          <ul className="checklist">
            {recipe.ingredients.map((ing, i) => {
              const header = ing.group && ing.group !== lastGroup ? ing.group : null
              lastGroup = ing.group
              return (
                <li key={i}>
                  {header && <h3 className="group">{header}</h3>}
                  <label className={checked.has(i) ? 'done' : ''}>
                    <input type="checkbox" checked={checked.has(i)} onChange={() => toggle(i)} />
                    <span>{displayIngredient(ing, factor, units)}</span>
                  </label>
                </li>
              )
            })}
          </ul>
        </section>

        <section className="steps">
          <h2>Steps</h2>
          {recipe.steps.length === 0 && <p className="muted">No steps listed.</p>}
          <ol>
            {recipe.steps.map((s, i) => <li key={i}>{displayStep(s.text, units)}</li>)}
          </ol>
        </section>
      </div>

      <MadeThis recipe={recipe} onChanged={reloadPhotos} />

      <Comments recipe={recipe} />
    </article>
  )
}
