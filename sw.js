/* Hand-written service worker: app shell offline, network-first navigations.
   Version bump invalidates old caches on activate.
   Paths are relative to the registration scope, so the app works at the domain
   root and from a subpath such as /animation-studio/ on GitHub Pages. */
const VERSION = 'v3'
const SHELL_CACHE = `shell-${VERSION}`
const RUNTIME_CACHE = `runtime-${VERSION}`
const SCOPE = self.registration.scope
const at = (path) => new URL(path, SCOPE).href

const SHELL = [
  at('./'),
  at('./index.html'),
  at('./manifest.webmanifest'),
  at('./icons/icon-192.png'),
  at('./icons/icon-512.png'),
  at('./icons/maskable-512.png'),
]

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((key) => key !== SHELL_CACHE && key !== RUNTIME_CACHE)
          .map((key) => caches.delete(key)),
      ))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  // Never cache API traffic: Supabase, Edge Functions, anything cross-origin.
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/functions/') || url.pathname.startsWith('/rest/')) return
  // Only handle our own scope (other apps may share the origin).
  if (!request.url.startsWith(SCOPE)) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone()
          caches.open(SHELL_CACHE).then((cache) => cache.put(at('./index.html'), copy)).catch(() => {})
          return response
        })
        .catch(async () => (await caches.match(at('./index.html'))) ?? Response.error()),
    )
    return
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {})
          }
          return response
        })
        .catch(() => cached ?? Response.error())
      return cached ?? network
    }),
  )
})
