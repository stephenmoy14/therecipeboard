import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { useAuth } from '../auth/AuthProvider'
import { getCookbook, type CookbookDetail } from '../lib/cookbooks'
import { formatMinutes, getProfileCards, ownerPhotos } from '../lib/recipes'
import type { ProfileCard, RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { DIET_LABEL } from '../lib/diet'

// A whole cookbook laid out for paper: a cover, a contents page, then one recipe
// per page. "Save as PDF" in the browser's print dialog makes the PDF.
export function PrintCookbookPage() {
  const { id = '' } = useParams()
  const { user } = useAuth()
  const [detail, setDetail] = useState<CookbookDetail | null | undefined>(undefined)
  const [people, setPeople] = useState<Record<string, ProfileCard>>({})
  const [withPhotos, setWithPhotos] = useState(true)

  useEffect(() => {
    getCookbook(id, user?.id ?? null)
      .then(async (d) => {
        setDetail(d)
        if (d) setPeople(await getProfileCards(d.links.map((l) => l.recipes?.owner_id ?? '').filter(Boolean)))
      })
      .catch(() => setDetail(null))
  }, [id, user])

  // Chapters follow the cookbook's sections; recipes without one come last under "Other".
  const chapters = useMemo(() => {
    if (!detail) return []
    const ids = new Set(detail.sections.map((s) => s.id))
    const pick = (keep: (sectionId: string | null) => boolean) =>
      detail.links.filter((l) => keep(l.section_id)).map((l) => l.recipes).filter((r): r is RecipeWithPhotos => !!r)
    const list = detail.sections.map((s) => ({ name: s.name as string | null, recipes: pick((id) => id === s.id) }))
    list.push({ name: detail.sections.length ? 'Other' : null, recipes: pick((id) => !id || !ids.has(id)) })
    return list.filter((c) => c.recipes.length)
  }, [detail])
  const recipes = useMemo(() => chapters.flatMap((c) => c.recipes), [chapters])
  const hasChapters = chapters.some((c) => c.name)
  const urls = useSignedUrls(withPhotos ? recipes.map((r) => ownerPhotos(r)[0]?.storage_path) : [])

  if (detail === undefined) return <div className="loading">Loading…</div>
  if (!detail) return <div className="page"><p>This cookbook isn't available.</p></div>

  return (
    <div className="print-book">
      <div className="print-toolbar no-print">
        <Link to={`/cookbooks/${id}`} className="btn btn-small">← Back</Link>
        <label className="radio"><input type="checkbox" checked={withPhotos} onChange={(e) => setWithPhotos(e.target.checked)} /> Photos</label>
        <button className="btn btn-primary btn-small" onClick={() => window.print()}>Print or save as PDF</button>
      </div>

      <section className="print-cover print-page">
        <h1>{detail.cookbook.name}</h1>
        {detail.cookbook.description && <p className="print-cover-desc">{detail.cookbook.description}</p>}
        <p className="muted">{recipes.length} recipes · The Recipe Board · {new Date().getFullYear()}</p>
      </section>

      <section className="print-contents print-page">
        <h2>Contents</h2>
        {hasChapters ? (
          chapters.map((c) => (
            <div key={c.name ?? 'all'} className="print-contents-chapter">
              <h3>{c.name}</h3>
              <ol>{c.recipes.map((r) => <li key={r.id}>{r.title}</li>)}</ol>
            </div>
          ))
        ) : (
          <ol>{recipes.map((r) => <li key={r.id}>{r.title}</li>)}</ol>
        )}
      </section>

      {chapters.map((c) => (
        <div key={c.name ?? 'all'}>
          {hasChapters && (
            <section className="print-chapter print-page">
              <h1>{c.name}</h1>
              <p className="muted">{c.recipes.length} {c.recipes.length === 1 ? 'recipe' : 'recipes'}</p>
            </section>
          )}
          {c.recipes.map((r) => (
            <PrintRecipe key={r.id} recipe={r} photoUrl={withPhotos ? urls[ownerPhotos(r)[0]?.storage_path ?? ''] : undefined}
              author={people[r.owner_id]?.display_name} />
          ))}
        </div>
      ))}
    </div>
  )
}

export function PrintRecipe({ recipe, photoUrl, author }: { recipe: RecipeWithPhotos; photoUrl?: string; author?: string }) {
  let lastGroup: string | null = null
  const meta = [
    recipe.servings && `Serves ${recipe.servings}`,
    recipe.prep_min && `Prep ${formatMinutes(recipe.prep_min)}`,
    recipe.cook_min && `Cook ${formatMinutes(recipe.cook_min)}`,
    ...(recipe.diet ?? []).map((d) => DIET_LABEL[d] ?? d),
  ].filter(Boolean)

  return (
    <article className="print-recipe print-page">
      <h2>{recipe.title}</h2>
      <p className="print-byline">
        {[author && `by ${author}`, recipe.source_name && `from ${recipe.source_name}`].filter(Boolean).join(' · ')}
      </p>
      {meta.length > 0 && <p className="print-meta">{meta.join(' · ')}</p>}
      {photoUrl && <img className="print-photo" src={photoUrl} alt="" />}
      {recipe.description && <p className="print-story">{recipe.description}</p>}
      <div className="print-columns">
        <div>
          <h3>Ingredients</h3>
          <ul>
            {recipe.ingredients.map((ing, i) => {
              const header = ing.group && ing.group !== lastGroup ? ing.group : null
              lastGroup = ing.group
              return (
                <li key={i}>
                  {header && <strong className="print-group">{header}</strong>}
                  {ing.text}
                </li>
              )
            })}
          </ul>
        </div>
        <div>
          <h3>Steps</h3>
          <ol>{recipe.steps.map((s, i) => <li key={i}>{s.text}</li>)}</ol>
        </div>
      </div>
    </article>
  )
}
