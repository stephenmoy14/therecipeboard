import { useEffect, useState } from 'react'
import { signedUrls } from './photos'

export function useSignedUrls(paths: (string | null | undefined)[]): Record<string, string> {
  const [urls, setUrls] = useState<Record<string, string>>({})
  const key = paths.filter(Boolean).join('|')

  useEffect(() => {
    const list = key ? key.split('|') : []
    if (!list.length) return
    let cancelled = false
    signedUrls(list).then((next) => {
      if (!cancelled) setUrls((prev) => ({ ...prev, ...next }))
    })
    return () => {
      cancelled = true
    }
  }, [key])

  return urls
}
