import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { getProfileCards, getRecipe, ownerPhotos } from '../lib/recipes'
import type { RecipeWithPhotos } from '../lib/types'
import { useSignedUrls } from '../lib/useSignedUrls'
import { PrintRecipe } from './PrintCookbookPage'

export function PrintRecipePage() {
  const { id = '' } = useParams()
  const [recipe, setRecipe] = useState<RecipeWithPhotos | null | undefined>(undefined)
  const [author, setAuthor] = useState<string | undefined>()
  const [withPhoto, setWithPhoto] = useState(true)

  useEffect(() => {
    getRecipe(id)
      .then(async (r) => {
        setRecipe(r)
        if (r) setAuthor((await getProfileCards([r.owner_id]))[r.owner_id]?.display_name)
      })
      .catch(() => setRecipe(null))
  }, [id])

  const cover = recipe ? ownerPhotos(recipe)[0]?.storage_path : undefined
  const urls = useSignedUrls(withPhoto ? [cover] : [])

  if (recipe === undefined) return <div className="loading">Loading…</div>
  if (!recipe) return <div className="page"><p>This recipe isn't available.</p></div>

  return (
    <div className="print-book">
      <div className="print-toolbar no-print">
        <Link to={`/recipes/${id}`} className="btn btn-small">← Back</Link>
        <label className="radio"><input type="checkbox" checked={withPhoto} onChange={(e) => setWithPhoto(e.target.checked)} /> Photo</label>
        <button className="btn btn-primary btn-small" onClick={() => window.print()}>Print or save as PDF</button>
      </div>
      <PrintRecipe recipe={recipe} photoUrl={withPhoto && cover ? urls[cover] : undefined} author={author} />
    </div>
  )
}
