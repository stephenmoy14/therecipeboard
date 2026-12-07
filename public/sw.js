// The Recipe Board service worker: lets the installed app open without a
// connection and shows recipes and photos you've already viewed.
// Bump VERSION to drop old caches after a big change.
const VERSION = 'v1'
const APP = `app-${VERSION}` // the app itself (HTML, scripts, styles, icons)
const DATA = 'data' // recipes and other data you've viewed
const IMAGES = 'images' // recipe photos you've viewed

const APP_SHELL = ['/', '/index.html', '/manifest.webmanifest', '/favicon.svg', '/icon-192.png']

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(APP).then((c) => c.addAll(APP_SHELL)).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('app-') && k !== APP).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

// Signing out clears everything personal from this device.
self.addEventListener('message', (event) => {
  if (event.data?.type === 'clear-user-data') {
    event.waitUntil(Promise.all([caches.delete(DATA), caches.delete(IMAGES)]))
  }
})

async function networkFirst(request, cacheName, cacheKey = request) {
  const cache = await caches.open(cacheName)
  try {
    const response = await fetch(request)
    if (response.ok) cache.put(cacheKey, response.clone())
    return response
  } catch (err) {
    const cached = await cache.match(cacheKey, { ignoreVary: true })
    if (cached) return cached
    throw err
  }
}

async function cacheFirst(request, cacheName, cacheKey = request) {
  const cache = await caches.open(cacheName)
  const cached = await cache.match(cacheKey, { ignoreVary: true })
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) cache.put(cacheKey, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)

  // Pages: try the network, fall back to the saved app.
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).catch(async () => (await caches.match('/index.html')) || Response.error()))
    return
  }

  // Our server functions always need the network.
  if (url.origin === self.location.origin && url.pathname.startsWith('/api/')) return

  // Built scripts and styles have unique names: keep the first copy.
  if (url.origin === self.location.origin && (url.pathname.startsWith('/assets/') || /\.(png|svg|webmanifest)$/.test(url.pathname))) {
    event.respondWith(cacheFirst(request, APP))
    return
  }

  // Recipe photos: signed links change every hour, so save them by file path.
  if (url.pathname.includes('/storage/v1/object/sign/')) {
    event.respondWith(cacheFirst(request, IMAGES, new Request(url.origin + url.pathname)))
    return
  }

  // Recipe data: fresh when online, last copy when offline.
  if (url.pathname.includes('/rest/v1/')) {
    event.respondWith(networkFirst(request, DATA))
    return
  }

  // Fonts.
  if (url.hostname.endsWith('fonts.googleapis.com') || url.hostname.endsWith('fonts.gstatic.com')) {
    event.respondWith(cacheFirst(request, APP))
  }
})
