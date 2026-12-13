// Service worker SECTOR ONE : met en cache l'INTERFACE de l'application (jamais les données,
// qui restent chiffrées dans IndexedDB). Réseau d'abord pour la page (mises à jour), cache d'abord
// pour les fichiers versionnés ; fonctionne hors connexion.
const CACHE = 'sectorone-shell-v3'

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['./', './index.html', './manifest.webmanifest', './icon-192.png'])).then(() => self.skipWaiting()))
})

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()))
})

self.addEventListener('fetch', (e) => {
  const req = e.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== location.origin) return
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/precache.json')) return
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put('./index.html', copy)); return res })
      .catch(() => caches.match('./index.html', { ignoreVary: true }).then((r) => r || caches.match('./', { ignoreVary: true }))))
    return
  }
  e.respondWith(caches.match(req, { ignoreVary: true }).then((hit) => hit || fetch(req).then((res) => {
    if (res.ok && (url.pathname.includes('/assets/') || /\.(png|webmanifest|js|css)$/.test(url.pathname))) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)) }
    return res
  })))
})

// Mise en cache COMPLÈTE de l'interface (y compris les modules chargés à la demande : lecture PDF,
// Excel, Numbers, images) pour un fonctionnement hors connexion. Demandée par la page à chaque ouverture en ligne.
async function precacheAll() {
  const res = await fetch('./precache.json', { cache: 'no-store' })
  if (!res.ok) return
  const { files } = await res.json()
  const cache = await caches.open(CACHE)
  const wanted = new Set(files.map((f) => new URL('./' + f, self.registration.scope).href))
  for (const href of wanted) { if (!(await cache.match(href, { ignoreVary: true }))) { try { const r = await fetch(href); if (r.ok) await cache.put(href, r) } catch (e) { /* réessayé à la prochaine ouverture */ } } }
  // Nettoyage des fichiers d'anciennes versions.
  for (const req of await cache.keys()) if (req.url.includes('/assets/') && !wanted.has(req.url)) await cache.delete(req)
}
self.addEventListener('message', (e) => { if (e.data && e.data.type === 'precache') e.waitUntil(precacheAll()) })

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  const hash = (e.notification.data && e.notification.data.hash) || '#/rappels'
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((cs) => {
    for (const c of cs) { c.postMessage({ type: 'open', hash }); return c.focus() }
    return self.clients.openWindow('./' + hash)
  }))
})
