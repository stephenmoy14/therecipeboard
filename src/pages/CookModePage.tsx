import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { findDurations, formatClock } from '../lib/durations'
import { displayIngredient, displayStep, loadUnitSystem } from '../lib/units'
import { getRecipe } from '../lib/recipes'
import type { RecipeWithPhotos } from '../lib/types'

type Timer = { id: number; label: string; endsAt: number; done: boolean }

// Keep the screen on while cooking (where the browser supports it).
function useWakeLock() {
  const [active, setActive] = useState(false)
  useEffect(() => {
    let lock: WakeLockSentinel | null = null
    let stopped = false
    async function acquire() {
      try {
        if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return
        lock = await navigator.wakeLock.request('screen')
        setActive(true)
        lock.addEventListener('release', () => setActive(false))
      } catch {
        setActive(false)
      }
    }
    const onVisible = () => !stopped && acquire()
    acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      stopped = true
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [])
  return active
}

function beep() {
  try {
    const ctx = new AudioContext()
    for (let i = 0; i < 3; i++) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.frequency.value = 880
      gain.gain.value = 0.2
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + i * 0.4)
      osc.stop(ctx.currentTime + i * 0.4 + 0.2)
    }
    navigator.vibrate?.([300, 150, 300, 150, 300])
  } catch {
    /* no sound available */
  }
}

export function CookModePage() {
  const { id = '' } = useParams()
  const [params] = useSearchParams()
  const factor = Number(params.get('x')) > 0 ? Number(params.get('x')) : 1

  const [recipe, setRecipe] = useState<RecipeWithPhotos | null | undefined>(undefined)
  const [step, setStep] = useState(0)
  const [showIngredients, setShowIngredients] = useState(false)
  const [checked, setChecked] = useState<Set<number>>(new Set())
  const [timers, setTimers] = useState<Timer[]>([])
  const [units] = useState(loadUnitSystem) // same choice as on the recipe page
  const [now, setNow] = useState(Date.now())
  const wakeLock = useWakeLock()
  const touchStart = useRef<number | null>(null)

  useEffect(() => {
    getRecipe(id).then(setRecipe).catch(() => setRecipe(null))
  }, [id])

  const total = recipe?.steps.length ?? 0
  const go = useCallback((delta: number) => setStep((s) => Math.min(Math.max(s + delta, 0), Math.max(total - 1, 0))), [total])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); go(1) }
      if (e.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  // Tick while timers run; ring when one finishes.
  useEffect(() => {
    if (!timers.some((t) => !t.done)) return
    const tick = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      setTimers((list) => {
        let rang = false
        const next = list.map((timer) => {
          if (!timer.done && timer.endsAt <= t) {
            rang = true
            return { ...timer, done: true }
          }
          return timer
        })
        if (rang) beep()
        return rang ? next : list
      })
    }, 500)
    return () => window.clearInterval(tick)
  }, [timers])

  if (recipe === undefined) return <div className="loading">Loading…</div>
  if (recipe === null) {
    return (
      <div className="cook cook-empty">
        <p>This recipe isn't available.</p>
        <Link to="/" className="btn">Back</Link>
      </div>
    )
  }

  const current = recipe.steps[step]
  const durations = current ? findDurations(current.text) : []

  function startTimer(label: string, seconds: number) {
    setNow(Date.now())
    setTimers((list) => [...list, { id: Date.now(), label, endsAt: Date.now() + seconds * 1000, done: false }])
  }

  return (
    <div
      className="cook"
      onTouchStart={(e) => { touchStart.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchStart.current == null) return
        const dx = e.changedTouches[0].clientX - touchStart.current
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
        touchStart.current = null
      }}
    >
      <header className="cook-top">
        <Link to={`/recipes/${recipe.id}`} className="btn btn-small">✕ Exit</Link>
        <span className="cook-title">{recipe.title}</span>
        <button className="btn btn-small" onClick={() => setShowIngredients((v) => !v)}>
          {showIngredients ? 'Steps' : 'Ingredients'}
        </button>
      </header>

      {timers.length > 0 && (
        <div className="cook-timers">
          {timers.map((t) => (
            <span key={t.id} className={`cook-timer ${t.done ? 'done' : ''}`}>
              {t.done ? `⏰ ${t.label} done` : `⏱ ${formatClock((t.endsAt - now) / 1000)}`}
              <button aria-label="Dismiss timer" onClick={() => setTimers((l) => l.filter((x) => x.id !== t.id))}>✕</button>
            </span>
          ))}
        </div>
      )}

      {showIngredients ? (
        <ul className="cook-ingredients">
          {recipe.ingredients.map((ing, i) => (
            <li key={i}>
              <label className={checked.has(i) ? 'done' : ''}>
                <input type="checkbox" checked={checked.has(i)} onChange={() => setChecked((prev) => {
                  const next = new Set(prev)
                  if (next.has(i)) next.delete(i)
                  else next.add(i)
                  return next
                })} />
                <span>{ing.group && (i === 0 || recipe.ingredients[i - 1].group !== ing.group) ? <em className="muted">{ing.group}: </em> : null}{displayIngredient(ing, factor, units)}</span>
              </label>
            </li>
          ))}
        </ul>
      ) : total === 0 ? (
        <p className="cook-step">This recipe has no steps yet.</p>
      ) : (
        <main className="cook-main">
          <p className="cook-count">Step {step + 1} of {total}</p>
          <p className="cook-step">{displayStep(current.text, units)}</p>
          {durations.length > 0 && (
            <div className="row wrap">
              {durations.map((d, i) => (
                <button key={i} className="btn" onClick={() => startTimer(d.label, d.seconds)}>⏱ Start {d.label} timer</button>
              ))}
            </div>
          )}
        </main>
      )}

      {!showIngredients && total > 0 && (
        <footer className="cook-nav">
          <button className="btn" onClick={() => go(-1)} disabled={step === 0}>← Back</button>
          <div className="cook-dots" aria-hidden="true">
            {recipe.steps.map((_, i) => <span key={i} className={i === step ? 'on' : ''} />)}
          </div>
          {step < total - 1
            ? <button className="btn btn-primary" onClick={() => go(1)}>Next →</button>
            : <Link to={`/recipes/${recipe.id}`} className="btn btn-primary">Done 🎉</Link>}
        </footer>
      )}
      {!wakeLock && <p className="cook-hint muted">Tip: your screen may turn off. Tap it now and then, or change your display settings.</p>}
    </div>
  )
}
