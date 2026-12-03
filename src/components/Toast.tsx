import { useEffect, useState } from 'react'

// Tiny app-wide toast: call toast('Added to Family') from anywhere.
const EVENT = 'app-toast'

export function toast(message: string, kind: 'info' | 'error' = 'info') {
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { message, kind } }))
}

export function Toaster() {
  const [current, setCurrent] = useState<{ message: string; kind: string; id: number } | null>(null)

  useEffect(() => {
    let timer: number | undefined
    function onToast(e: Event) {
      const { message, kind } = (e as CustomEvent<{ message: string; kind: string }>).detail
      setCurrent({ message, kind, id: Date.now() })
      window.clearTimeout(timer)
      timer = window.setTimeout(() => setCurrent(null), kind === 'error' ? 6000 : 3000)
    }
    window.addEventListener(EVENT, onToast)
    return () => {
      window.removeEventListener(EVENT, onToast)
      window.clearTimeout(timer)
    }
  }, [])

  if (!current) return null
  return (
    <div key={current.id} className={`toast ${current.kind === 'error' ? 'toast-error' : ''}`} role="status">
      {current.message}
    </div>
  )
}
