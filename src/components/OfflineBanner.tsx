import { useEffect, useState } from 'react'

// Shown while the device has no connection.
export function OfflineBanner() {
  const [offline, setOffline] = useState(!navigator.onLine)
  useEffect(() => {
    const on = () => setOffline(false)
    const off = () => setOffline(true)
    window.addEventListener('online', on)
    window.addEventListener('offline', off)
    return () => {
      window.removeEventListener('online', on)
      window.removeEventListener('offline', off)
    }
  }, [])
  if (!offline) return null
  return <div className="offline-banner" role="status">You're offline — showing recipes saved on this device. Changes need a connection.</div>
}
