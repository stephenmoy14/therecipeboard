import { useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { drivePickerConfigured, pickGoogleDocText } from '../lib/drivePicker'
import { importFromUrl, scanImages, tidyText, type ScanKind } from '../lib/importApi'
import { parseRecipeText, type RecipeDraft } from '../lib/importText'
import { Icon, type IconName } from '../components/Icon'

type Tab = 'link' | 'paste' | 'scan'

// Bring a recipe in from a website, pasted text, or a photo of a recipe card.
// Every route ends in the normal editor, filled in, so you can check it first.
export function ImportPage() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const initialTab = params.get('tab')
  const [tab, setTab] = useState<Tab>(initialTab === 'paste' || initialTab === 'scan' ? initialTab : 'link')
  const [url, setUrl] = useState('')
  const [text, setText] = useState('')
  const [cards, setCards] = useState<File[]>([])
  const [keepCard, setKeepCard] = useState(true)
  const [scanKind, setScanKind] = useState<ScanKind>('card')
  const libraryInput = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const cardInput = useRef<HTMLInputElement>(null)

  // Keep ?cookbook=&section= so the saved recipe lands in that cookbook.
  const target = new URLSearchParams()
  for (const key of ['cookbook', 'section']) {
    const v = params.get(key)
    if (v) target.set(key, v)
  }
  const editorUrl = `/recipes/new${target.toString() ? `?${target}` : ''}`

  function openEditor(draft: RecipeDraft) {
    navigate(editorUrl, { state: { draft } })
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
      <Link to={editorUrl} className="link">← Type it in instead</Link>
      <h1>Import a recipe</h1>
      <p className="muted">Whichever way you choose, you'll see it in the editor to check before saving.</p>

      <div className="tabs" role="tablist">
        {([['link', 'Website', 'link'], ['paste', 'Paste or Doc', 'file'], ['scan', 'Photo', 'camera']] as [Tab, string, IconName][]).map(([key, label, icon]) => (
          <button key={key} role="tab" aria-selected={tab === key} className={tab === key ? 'active' : ''}
            onClick={() => { setTab(key); setError(null) }}><Icon name={icon} size={16} /><span>{label}</span></button>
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
                <Icon name="file" /><span>{busy === 'drive' ? 'Opening Google Drive…' : 'Open a Google Doc'}</span>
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
              <Icon name="sparkle" /><span>{busy === 'tidy' ? 'Tidying…' : 'Tidy with AI'}</span>
            </button>
          </div>
        </div>
      )}

      {tab === 'scan' && (
        <div className="stack">
          <div className="segmented" aria-label="What are you scanning?">
            <button className={scanKind === 'card' ? 'active' : ''} onClick={() => { setScanKind('card'); setKeepCard(true) }}>
              Family recipe card
            </button>
            <button className={scanKind === 'screenshot' ? 'active' : ''} onClick={() => { setScanKind('screenshot'); setKeepCard(false) }}>
              Screenshot or cookbook page
            </button>
          </div>
          <p className="muted">
            {scanKind === 'card'
              ? 'Take a clear, well-lit photo of the card, straight on. Add the back too if the recipe continues there.'
              : 'Add screenshots from a website, Instagram or TikTok, or photos of a cookbook page. If the recipe spans several screenshots, add them in order.'}
            {' '}Up to 3 images.
          </p>
          <div className="photo-strip">
            {cards.map((f, i) => (
              <div key={i} className="photo-tile">
                <img src={URL.createObjectURL(f)} alt="" />
                <div className="photo-tile-actions">
                  <span />
                  <button type="button" onClick={() => setCards((c) => c.filter((_, j) => j !== i))} aria-label="Remove photo"><Icon name="x" size={14} /></button>
                  <span />
                </div>
              </div>
            ))}
            {cards.length < 3 && (
              <>
                <button type="button" className="photo-add" onClick={() => cardInput.current?.click()}><Icon name="camera" size={22} /><span>Take photo</span></button>
                <button type="button" className="photo-add" onClick={() => libraryInput.current?.click()}>
                  <Icon name="image" size={22} /><span>{scanKind === 'screenshot' ? 'Choose screenshots' : 'Choose from photos'}</span>
                </button>
              </>
            )}
          </div>
          <input ref={cardInput} type="file" accept="image/*" capture="environment" hidden
            onChange={(e) => { const f = e.target.files?.[0]; if (f) setCards((c) => [...c, f].slice(0, 3)); e.target.value = '' }} />
          <input ref={libraryInput} type="file" accept="image/*" multiple hidden
            onChange={(e) => { const fs = [...(e.target.files ?? [])]; setCards((c) => [...c, ...fs].slice(0, 3)); e.target.value = '' }} />
          <label className="toggle">
            <input type="checkbox" checked={keepCard} onChange={(e) => setKeepCard(e.target.checked)} />
            <span>
              <strong>{scanKind === 'card' ? 'Keep the card photo with the recipe' : 'Keep the images with the recipe'}</strong>
              <span className="muted block">
                {scanKind === 'card'
                  ? 'So the handwriting is saved too.'
                  : 'They belong to whoever posted them, so they stay private even if the recipe is made public.'}
              </span>
            </span>
          </label>
          <button className="btn btn-primary" disabled={!cards.length || !!busy}
            onClick={() => run('scan', async () => ({
              ...(await scanImages(cards, scanKind)),
              images: keepCard ? cards : [],
              imagesFromWebsite: scanKind === 'screenshot',
            }))}>
            {busy === 'scan' ? 'Reading… (this can take a few seconds)' : scanKind === 'card' ? 'Read the card' : 'Read the recipe'}
          </button>
          <p className="muted hint">
            Images are sent to Google's Gemini service to read the text. Check the result in the editor — handwriting can be tricky.
          </p>
        </div>
      )}

      {error && <p className="error">{error}</p>}
    </section>
  )
}
