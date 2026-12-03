import { useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { drivePickerConfigured, pickGoogleDocText } from '../lib/drivePicker'
import { importFromUrl, scanCard, tidyText } from '../lib/importApi'
import { parseRecipeText, type RecipeDraft } from '../lib/importText'

type Tab = 'link' | 'paste' | 'scan'

// Bring a recipe in from a website, pasted text, or a photo of a recipe card.
// Every route ends in the normal editor, filled in, so you can check it first.
export function ImportPage() {
  const navigate = useNavigate()
  const [tab, setTab] = useState<Tab>('link')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [cards, setCards] = useState<File[]>([])
  const [keepCard, setKeepCard] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cardInput = useRef<HTMLInputElement>(null)

  function openEditor(draft: RecipeDraft) {
    navigate('/recipes/new', { state: { draft } })
  }

  async function run(label: string, work: () => Promise<RecipeDraft>) {
    setBusy(label)
    setError(null)
    try {
      openEditor(await work())
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
      setBusy(null)
    }
  }

  return (
    <section className="page narrow-wide">
      <Link to="/recipes/new" className="link">← Type it in instead</Link>
      <h1>Import a recipe</h1>
      <p className="muted">Whichever way you choose, you'll see it in the editor to check before saving.</p>

      <div className="tabs" role="tablist">
        {([['link', 'From a website'], ['paste', 'Paste or Google Doc'], ['scan', 'Scan a recipe card']] as [Tab, string][]).map(([key, label]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''}
            onClick={() => { setTab(key); setError(null) }}>{label}</button>
        ))}
      </div>

      {tab === 'link' && (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); if (url.trim()) run('link', () => importFromUrl(url.trim())) }}>
          <label className="field">
            <span>Recipe link</span>
            <input type="url" inputMode="url" placeholder="https://www.example.com/best-apple-pie" value={url}
              onChange={(e) => setUrl(e.target.value)} required />
            <span className="hint">Works with most recipe sites. The site is credited as the source.</span>
          </label>
          <button className="btn btn-primary" disabled={!!busy}>{busy === 'link' ? 'Reading the page…' : 'Import'}</button>
        </form>
      )}

      {tab === 'paste' && (
        <div className="stack">
          {drivePickerConfigured && (
            <div className="row wrap">
              <button className="btn" disabled={!!busy} onClick={async () => {
                setBusy('drive')
                setError(null)
                try {
                  const picked = await pickGoogleDocText()
                  if (picked) setText(picked.text.trim())
                } catch (e) {
                  const msg = e instanceof Error ? e.message : String(e)
                  if (msg !== 'Cancelled.') setError(msg)
                } finally {
                  setBusy(null)
                }
              }}>
                {busy === 'drive' ? 'Opening Google Drive…' : '📄 Open a Google Doc'}
              </button>
              <span className="hint">The app can only read the doc you pick.</span>
            </div>
          )}
          <label className="field">
            <span>Recipe text</span>
            <textarea rows={14} value={text} onChange={(e) => setText(e.target.value)}
              placeholder={'Grandma’s Banana Bread\nServes 8\n\nIngredients\n3 ripe bananas\n1/3 cup melted butter\n…\n\nInstructions\n1. Heat the oven to 350°F.\n…'} />
            <span className="hint">Copy from a Google Doc, an email or a website. The first line becomes the title.</span>
          </label>
          <div className="row wrap">
            <button className="btn btn-primary" disabled={!text.trim() || !!busy} onClick={() => openEditor(parseRecipeText(text))}>
              Fill in the recipe
            </button>
            <button className="btn" disabled={!text.trim() || !!busy} onClick={() => run('tidy', () => tidyText(text))}
              title="Uses AI to sort messy text into ingredients and steps">
              {busy === 'tidy' ? 'Tidying…' : '✨ Tidy with AI'}
            </button>
          </div>
        </div>
      )}

      {tab === 'scan' && (
        <div className="stack">
          <p className="muted">
            Take a clear, well-lit photo of the card, straight on. Add the back too if the recipe continues there (up to 3 photos).
          </p>
          <div className="photo-strip">
            {cards.map((f, i) => (
              <div key={i} className="photo-tile">
                <img src={URL.createObjectURL(f)} alt="" />
                <div className="photo-tile-actions">
                  <span />
                  <button type="button" onClick={() => setCards((c) => c.filter((_, j) => j !== i))} aria-label="Remove photo">✕</button>
                  <span />
                </div>
              </div>
            ))}
            {cards.length < 3 && (
              <button type="button" className="photo-add" onClick={() => cardInput.current?.click()}>
                {cards.length ? '+ Back of card' : '📷 Photo of card'}
              </button>
            )}
          </div>
          <input ref={cardInput} type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) setCards((c) => [...c, f]); e.target.value = '' }} />
          <label className="toggle">
            <input type="checkbox" checked={keepCard} onChange={(e) => setKeepCard(e.target.checked)} />
            <span><strong>Keep the card photo with the recipe</strong><span className="muted block">So the handwriting is saved too.</span></span>
          </label>
          <button className="btn btn-primary" disabled={!cards.length || !!busy}
            onClick={() => run('scan', async () => ({ ...(await scanCard(cards)), images: keepCard ? cards : [] }))}>
            {busy === 'scan' ? 'Reading the card… (this can take a few seconds)' : 'Read the card'}
          </button>
          <p className="muted hint">
            Photos are sent to Google's Gemini service to read the text. Check the result in the editor — handwriting can be tricky.
          </p>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  )
}
