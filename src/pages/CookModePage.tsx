import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { findDurations, formatClock } from '../lib/durations'
import { displayIngredient, displayStep, loadUnitSystem } from '../lib/units'
import { getRecipe } from '../lib/recipes'
import { Icon } from '../components/Icon'
import type { RecipeWithPhotos } from '../lib/types'

// A running timer ends at endsAt; a paused one keeps the time left in pausedLeft.
type Timer = { id: number; label: string; total: number; endsAt: number; pausedLeft: number | null; done: boolean }

const timeLeft = (t: Timer, now: number) => (t.pausedLeft ?? Math.max(0, t.endsAt - now)) / 1000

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
  const [mainTimer, setMainTimer] = useState<number | null>(null)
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
    if (!timers.some((t) => !t.done && t.pausedLeft === null)) return
    const tick = window.setInterval(() => {
      const t = Date.now()
      setNow(t)
      setTimers((list) => {
        let rang = false
        const next = list.map((timer) => {
          if (!timer.done && timer.pausedLeft === null && timer.endsAt <= t) {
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
    const id = Date.now()
    setNow(id)
    setTimers((list) => [...list, { id, label, total: seconds * 1000, endsAt: id + seconds * 1000, pausedLeft: null, done: false }])
    setMainTimer(id)
  }
  const updateTimer = (id: number, f: (t: Timer) => Timer) => setTimers((list) => list.map((t) => (t.id === id ? f(t) : t)))
  function stopTimer(id: number) {
    setTimers((list) => list.filter((t) => t.id !== id))
    if (mainTimer === id) setMainTimer(null)
  }
  function addMinute(t: Timer) {
    const t0 = Date.now()
    setNow(t0)
    updateTimer(t.id, (x) => x.pausedLeft !== null
      ? { ...x, pausedLeft: x.pausedLeft + 60_000, total: x.total + 60_000 }
      : { ...x, endsAt: Math.max(x.endsAt, t0) + 60_000, total: x.total + 60_000, done: false })
  }
  function togglePause(t: Timer) {
    const t0 = Date.now()
    setNow(t0)
    updateTimer(t.id, (x) => x.pausedLeft !== null
      ? { ...x, endsAt: t0 + x.pausedLeft, pausedLeft: null }
      : { ...x, pausedLeft: Math.max(0, x.endsAt - t0) })
  }

  // The big timer: the one you picked, else one that's ringing, else the one ending soonest.
  const shown = timers.find((t) => t.id === mainTimer)
    ?? timers.find((t) => t.done)
    ?? [...timers].sort((a, b) => timeLeft(a, now) - timeLeft(b, now))[0]
  const others = timers.filter((t) => t !== shown)

  return (
    <div
      className={`cook ${shown ? 'has-timer' : ''}`}
      onTouchStart={(e) => { touchStart.current = e.touches[0].clientX }}
      onTouchEnd={(e) => {
        if (touchStart.current == null) return
        const dx = e.changedTouches[0].clientX - touchStart.current
        if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
        touchStart.current = null
      }}
    >
      <header className="cook-top">
        <Link to={`/recipes/${recipe.id}`} className="btn btn-compact" aria-label="Exit cook mode" title="Exit cook mode">
          <Icon name="x" /><span className="btn-label">Exit</span>
        </Link>
        <span className="cook-title">{recipe.title}</span>
        <button className={`btn btn-compact ${showIngredients ? 'active' : ''}`} onClick={() => setShowIngredients((v) => !v)}
          aria-label={showIngredients ? 'Show steps' : 'Show ingredients'} title={showIngredients ? 'Steps' : 'Ingredients'}>
          <Icon name={showIngredients ? 'steps' : 'list'} /><span className="btn-label">{showIngredients ? 'Steps' : 'Ingredients'}</span>
        </button>
      </header>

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
                <button key={i} className="btn cook-start-timer" onClick={() => startTimer(d.label, d.seconds)}>
                  <Icon name="timer" /><span>Start {d.label} timer</span>
                </button>
              ))}
            </div>
          )}
        </main>
      )}

      {shown && (
        <section className={`cook-timer-panel ${shown.done ? 'done' : ''} ${shown.pausedLeft !== null ? 'paused' : ''}`} aria-live="polite">
          {others.length > 0 && (
            <div className="cook-other-timers">
              {others.map((t) => (
                <button key={t.id} className={`cook-timer-pill ${t.done ? 'done' : ''}`} onClick={() => setMainTimer(t.id)}>
                  <Icon name="timer" size={14} />{t.done ? `${t.label} done` : formatClock(timeLeft(t, now))}
                </button>
              ))}
            </div>
          )}
          <p className="cook-timer-label">{shown.done ? `${shown.label} timer is done` : `${shown.label} timer${shown.pausedLeft !== null ? ' · paused' : ''}`}</p>
          <p className="cook-timer-clock">{shown.done ? "Time's up" : formatClock(timeLeft(shown, now))}</p>
          {!shown.done && (
            <div className="cook-timer-bar"><span style={{ width: `${Math.min(100, (1 - timeLeft(shown, now) * 1000 / shown.total) * 100)}%` }} /></div>
          )}
          <div className="cook-timer-actions">
            {shown.done ? (
              <button className="btn cook-timer-stop" onClick={() => stopTimer(shown.id)}><Icon name="check" /><span>Stop</span></button>
            ) : (
              <>
                <button className="btn" onClick={() => addMinute(shown)}><Icon name="plus" /><span>1 min</span></button>
                <button className="btn" onClick={() => togglePause(shown)}>
                  <Icon name={shown.pausedLeft !== null ? 'play' : 'pause'} /><span>{shown.pausedLeft !== null ? 'Resume' : 'Pause'}</span>
                </button>
                <button className="btn" onClick={() => stopTimer(shown.id)}><Icon name="x" /><span>Cancel</span></button>
              </>
            )}
          </div>
        </section>
      )}

      {!showIngredients && total > 0 && (
        <footer className="cook-nav">
          <button className="btn btn-compact cook-nav-btn" onClick={() => go(-1)} disabled={step === 0} aria-label="Previous step" title="Previous step">
            <Icon name="back" size={22} /><span className="btn-label">Back</span>
          </button>
          <div className="cook-dots" aria-hidden="true">
            {recipe.steps.map((_, i) => <span key={i} className={i === step ? 'on' : ''} />)}
          </div>
          {step < total - 1
            ? <button className="btn btn-primary btn-compact cook-nav-btn" onClick={() => go(1)} aria-label="Next step" title="Next step">
                <span className="btn-label">Next</span><Icon name="next" size={22} />
              </button>
            : <Link to={`/recipes/${recipe.id}`} className="btn btn-primary btn-compact cook-nav-btn" aria-label="Done" title="Done">
                <Icon name="check" size={22} /><span className="btn-label">Done</span>
              </Link>}
        </footer>
      )}
      {!wakeLock && !shown && <p className="cook-hint muted">Tip: your screen may turn off. Tap it now and then, or change your display settings.</p>}
    </div>
  )
}
