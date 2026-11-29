// Service worker mínimo: só guarda a "casca" do app pra ele abrir offline.
// O áudio baixado fica num cache separado (pastel-audio-v1), gerenciado pelo app.js.

const SHELL_CACHE = 'pastel-shell-v1'
const SHELL_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.webmanifest',
  './icon.png',
  './tracks.json',
]

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll(SHELL_FILES)))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim())
})

// Mesma origem: rede primeiro (pra pegar deploys novos), cache se estiver offline.
// Outras origens (o R2) não são interceptadas.
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url)
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const copy = response.clone()
        void caches.open(SHELL_CACHE).then((cache) => cache.put(event.request, copy))
        return response
      })
      .catch(() =>
        caches.match(event.request, { ignoreSearch: true }).then(
          (cached) => cached || caches.match('./index.html'),
        ),
      ),
  )
})
