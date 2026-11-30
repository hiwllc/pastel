// Service worker: guarda a "casca" do app (HTML, JS, CSS, ícones) pra ele
// abrir sem internet. O áudio baixado pra ouvir offline fica num cache próprio,
// gerenciado pelo app (não passa por aqui). Requisições pra outras origens
// (API, R2, Google Fonts) não são interceptadas.

const SHELL_CACHE = 'pastel-shell-v2'

// O servidor responde com "Vary: Origin". Os arquivos são guardados por um
// pedido sem Origin (a instalação), e o navegador pede os módulos JS COM
// Origin: sem ignoreVary o cache não acha nada e o app abre em branco offline
const MATCH_OPTIONS = { ignoreVary: true }

// Guarda já na instalação o HTML e TODOS os arquivos que ele carrega (JS, CSS
// com hash, ícones). Sem isso, eles só entravam no cache quando passavam pelo
// service worker, e na primeira visita o app carrega tudo ANTES de o service
// worker assumir: quem instalasse e ficasse sem internet abria uma tela branca
const precache = async () => {
  const cache = await caches.open(SHELL_CACHE)
  const response = await fetch('/', { cache: 'no-cache' })
  const html = await response.clone().text()
  await cache.put('/', response)
  const assets = new Set(
    [...html.matchAll(/(?:src|href)="(\/[^"]+)"/g)]
      .map((match) => match[1])
      .filter((path) => !path.startsWith('//')),
  )
  assets.add('/manifest.webmanifest')
  await cache.addAll([...assets])
}

self.addEventListener('install', (event) => {
  event.waitUntil(precache())
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter(
              (key) => key.startsWith('pastel-shell-') && key !== SHELL_CACHE,
            )
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  )
})

const putInCache = (request, response) => {
  if (response.ok) {
    const copy = response.clone()
    void caches.open(SHELL_CACHE).then((cache) => cache.put(request, copy))
  }
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) {
    return
  }

  // Arquivos do build têm hash no nome (/assets/index-abc123.js): nunca mudam,
  // então cache primeiro
  if (url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches
        .match(request, MATCH_OPTIONS)
        .then(
          (cached) =>
            cached ||
            fetch(request).then((response) => putInCache(request, response)),
        ),
    )
    return
  }

  // Navegação e o resto: rede primeiro (pega deploys novos), cache offline.
  // Qualquer rota do app (/pair, /playlists/x) cai no index.html em cache
  event.respondWith(
    fetch(request)
      .then((response) => putInCache(request, response))
      .catch(() =>
        caches
          .match(request, { ...MATCH_OPTIONS, ignoreSearch: true })
          .then((cached) => cached || caches.match('/', MATCH_OPTIONS)),
      ),
  )
})
