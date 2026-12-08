import { useEffect, useState } from 'react'
import { Icon } from './Icon'

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }

const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

// Settings: put the app on the home screen. Android/desktop Chrome offer a
// prompt; iPhone/iPad need Share → Add to Home Screen.
export function InstallApp() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(isStandalone())

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault()
      setPrompt(e as InstallPrompt)
    }
    const onInstalled = () => setInstalled(true)
    window.addEventListener('beforeinstallprompt', onPrompt)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  return (
    <section className="install-app">
      <div className="install-head">
        <img src="/icon-192.png" alt="" width="56" height="56" />
        <div>
          <h2>Install the app</h2>
          <span className="muted">The Recipe Board on your home screen</span>
        </div>
      </div>
      {installed ? (
        <p className="muted">It's installed on this device. Recipes you've opened are saved for when you're offline.</p>
      ) : prompt ? (
        <>
          <p className="muted">Open it from your home screen like any app, and see recipes you've opened even without a connection.</p>
          <button className="btn btn-primary" onClick={async () => {
            await prompt.prompt()
            const choice = await prompt.userChoice
            if (choice.outcome === 'accepted') setInstalled(true)
            setPrompt(null)
          }}>
            <Icon name="plus" /><span>Add to home screen</span>
          </button>
        </>
      ) : isIOS() ? (
        <p className="muted">
          In Safari, tap the <strong>Share</strong> button, then <strong>Add to Home Screen</strong>. It opens like an app,
          and recipes you've opened work offline.
        </p>
      ) : (
        <p className="muted">
          In Chrome or Edge, use the install icon in the address bar (or the browser menu → <strong>Install</strong>).
          On a phone, open this site in Safari (iPhone) or Chrome (Android).
        </p>
      )}
    </section>
  )
}
