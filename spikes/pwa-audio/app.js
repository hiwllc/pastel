// Fase 0 do Pastel na nuvem: valida se uma PWA no iPhone aguenta
// tocar com a tela bloqueada, avançar de faixa sozinha e tocar offline.
// Código descartável: sem framework e sem build, de propósito.

const AUDIO_CACHE = 'pastel-audio-v1'
const LOG_KEY = 'pastel-spike-log'
const LOG_LIMIT = 300

const audio = document.getElementById('audio')
const $ = (id) => document.getElementById(id)

let tracks = []
let currentIndex = -1
let currentObjectUrl = null
let lastPositionUpdate = 0

// ---------- log persistente ----------

function readLog() {
  try {
    return JSON.parse(localStorage.getItem(LOG_KEY) || '[]')
  } catch {
    return []
  }
}

function log(message) {
  const hidden = document.visibilityState === 'hidden' ? '[oculto] ' : ''
  const stamp = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  })
  const entries = [`${stamp} · ${hidden}${message}`, ...readLog()].slice(0, LOG_LIMIT)
  try {
    localStorage.setItem(LOG_KEY, JSON.stringify(entries))
  } catch {}
  $('log').textContent = entries.join('\n')
}

function renderLog() {
  $('log').textContent = readLog().join('\n')
}

// ---------- utilidades ----------

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return '0:00'
  const total = Math.floor(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function formatBytes(bytes) {
  if (!bytes) return '0 MB'
  if (bytes > 1e9) return `${(bytes / 1e9).toFixed(2)} GB`
  return `${(bytes / 1e6).toFixed(1)} MB`
}

// ---------- cache offline ----------

async function isCached(track) {
  const cache = await caches.open(AUDIO_CACHE)
  return Boolean(await cache.match(track.url))
}

async function downloadTrack(track) {
  log(`baixando "${track.title}"...`)
  const response = await fetch(track.url, { mode: 'cors' })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const cache = await caches.open(AUDIO_CACHE)
  const blob = await response.blob()
  await cache.put(
    track.url,
    new Response(blob, { headers: { 'Content-Type': blob.type || 'audio/mp4' } }),
  )
  log(`baixada "${track.title}" (${formatBytes(blob.size)})`)
}

async function removeTrack(track) {
  const cache = await caches.open(AUDIO_CACHE)
  await cache.delete(track.url)
  log(`removida do offline "${track.title}"`)
}

// Faixa baixada toca de um blob: URL (não depende do service worker
// interceptar o <audio>, que no Safari exige tratar Range na mão).
async function resolveSource(track) {
  const cache = await caches.open(AUDIO_CACHE)
  const cached = await cache.match(track.url)
  if (!cached) return { src: track.url, offline: false }
  const blob = await cached.blob()
  return { src: URL.createObjectURL(blob), offline: true }
}

// ---------- player ----------

async function playIndex(index) {
  const track = tracks[index]
  if (!track) return

  currentIndex = index
  const { src, offline } = await resolveSource(track)

  if (currentObjectUrl) URL.revokeObjectURL(currentObjectUrl)
  currentObjectUrl = offline ? src : null

  audio.src = src
  updateMediaSession(track)
  renderNowPlaying()
  renderTracks()

  try {
    await audio.play()
    log(`tocando "${track.title}" (${offline ? 'offline' : 'streaming'})`)
  } catch (error) {
    log(`play() recusado para "${track.title}": ${error.name}`)
  }
}

function togglePlay() {
  if (currentIndex === -1) {
    void playIndex(0)
    return
  }
  if (audio.paused) {
    void audio.play().catch((error) => log(`play() recusado: ${error.name}`))
  } else {
    audio.pause()
  }
}

function skip(direction) {
  const target = currentIndex + direction
  if (target < 0 || target >= tracks.length) return
  void playIndex(target)
}

function updateMediaSession(track) {
  if (!('mediaSession' in navigator)) return
  navigator.mediaSession.metadata = new MediaMetadata({
    title: track.title,
    artist: track.artist ?? '',
    album: 'Pastel',
    artwork: [{ src: track.cover || new URL('./icon.png', location.href).href, sizes: '512x512' }],
  })
}

function updatePositionState() {
  if (!('mediaSession' in navigator) || !navigator.mediaSession.setPositionState) return
  if (!Number.isFinite(audio.duration) || audio.duration <= 0) return
  try {
    navigator.mediaSession.setPositionState({
      duration: audio.duration,
      position: Math.min(audio.currentTime, audio.duration),
      playbackRate: audio.playbackRate,
    })
  } catch {}
}

function setupMediaSession() {
  if (!('mediaSession' in navigator)) {
    log('Media Session indisponível neste navegador')
    return
  }
  const handlers = {
    play: () => audio.play(),
    pause: () => audio.pause(),
    previoustrack: () => skip(-1),
    nexttrack: () => skip(1),
    seekto: (details) => {
      audio.currentTime = details.seekTime
      updatePositionState()
    },
  }
  for (const [action, handler] of Object.entries(handlers)) {
    try {
      navigator.mediaSession.setActionHandler(action, handler)
    } catch {
      log(`ação "${action}" não suportada`)
    }
  }
}

// ---------- render ----------

function renderNowPlaying() {
  const track = tracks[currentIndex]
  $('now-title').textContent = track ? track.title : 'Nada tocando'
  $('now-artist').textContent = track ? track.artist ?? '' : ''
  $('btn-play').textContent = audio.paused ? '▶' : '⏸'
}

async function renderTracks() {
  const list = $('tracks')
  const items = await Promise.all(
    tracks.map(async (track, index) => {
      const cached = await isCached(track)
      const li = document.createElement('li')
      if (index === currentIndex) li.classList.add('active')

      const info = document.createElement('div')
      info.className = 'info'
      const title = document.createElement('p')
      title.textContent = track.title
      const meta = document.createElement('p')
      meta.className = 'muted small'
      meta.textContent = track.artist ?? ''
      if (cached) {
        const badge = document.createElement('span')
        badge.className = 'badge'
        badge.textContent = ' · offline'
        meta.append(badge)
      }
      info.append(title, meta)

      const playButton = document.createElement('button')
      playButton.type = 'button'
      playButton.textContent = '▶'
      playButton.setAttribute('aria-label', `Tocar ${track.title}`)
      playButton.addEventListener('click', () => void playIndex(index))

      const offlineButton = document.createElement('button')
      offlineButton.type = 'button'
      offlineButton.textContent = cached ? 'Remover' : 'Baixar'
      offlineButton.addEventListener('click', async () => {
        offlineButton.disabled = true
        try {
          if (cached) await removeTrack(track)
          else await downloadTrack(track)
        } catch (error) {
          log(`falha ao ${cached ? 'remover' : 'baixar'} "${track.title}": ${error.message}`)
        }
        await renderTracks()
        await renderStorage()
      })

      li.append(info, playButton, offlineButton)
      return li
    }),
  )
  list.replaceChildren(...items)
}

async function renderStorage() {
  if (!navigator.storage?.estimate) {
    $('storage-info').textContent = 'navigator.storage indisponível'
    return
  }
  const { usage, quota } = await navigator.storage.estimate()
  const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : null
  $('storage-info').textContent =
    `Usado: ${formatBytes(usage)} de ${formatBytes(quota)} · ` +
    `persistente: ${persisted === null ? 'desconhecido' : persisted ? 'sim' : 'não'}`
}

// ---------- eventos do <audio> ----------

audio.addEventListener('play', () => {
  renderNowPlaying()
  log('evento play')
})
audio.addEventListener('pause', () => {
  renderNowPlaying()
  if (!audio.ended) log('evento pause')
})
audio.addEventListener('ended', () => {
  const next = currentIndex + 1
  if (next < tracks.length) {
    log(`terminou "${tracks[currentIndex].title}", avançando sozinho pra próxima`)
    void playIndex(next)
  } else {
    log('terminou a última faixa')
    renderNowPlaying()
  }
})
audio.addEventListener('error', () => {
  log(`erro no áudio: código ${audio.error?.code ?? '?'} ${audio.error?.message ?? ''}`)
})
audio.addEventListener('stalled', () => log('evento stalled (rede travou)'))
audio.addEventListener('loadedmetadata', () => {
  $('seek').max = String(Math.floor(audio.duration) || 0)
  $('time-total').textContent = formatTime(audio.duration)
  updatePositionState()
})
audio.addEventListener('timeupdate', () => {
  $('seek').value = String(Math.floor(audio.currentTime))
  $('time-current').textContent = formatTime(audio.currentTime)
  const now = Date.now()
  if (now - lastPositionUpdate > 5000) {
    lastPositionUpdate = now
    updatePositionState()
  }
})

$('seek').addEventListener('input', (event) => {
  audio.currentTime = Number(event.target.value)
  updatePositionState()
})
$('btn-play').addEventListener('click', togglePlay)
$('btn-prev').addEventListener('click', () => skip(-1))
$('btn-next').addEventListener('click', () => skip(1))
$('btn-clear-log').addEventListener('click', () => {
  localStorage.removeItem(LOG_KEY)
  renderLog()
})
$('btn-persist').addEventListener('click', async () => {
  if (!navigator.storage?.persist) {
    log('navigator.storage.persist() indisponível')
    return
  }
  const granted = await navigator.storage.persist()
  log(`armazenamento persistente: ${granted ? 'concedido' : 'negado'}`)
  await renderStorage()
})

document.addEventListener('visibilitychange', () => log(`app ${document.visibilityState === 'hidden' ? 'foi pro fundo' : 'voltou pra frente'}`))
window.addEventListener('online', () => log('rede: online'))
window.addEventListener('offline', () => log('rede: offline'))

// ---------- boot ----------

async function boot() {
  renderLog()
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true
  log(`app aberto (${standalone ? 'instalado na Tela de Início' : 'no navegador'})`)

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').catch((error) => {
      log(`service worker falhou: ${error.message}`)
    })
  }

  setupMediaSession()

  try {
    const response = await fetch('./tracks.json', { cache: 'no-cache' })
    tracks = await response.json()
  } catch (error) {
    $('tracks-error').hidden = false
    $('tracks-error').textContent = `Não consegui carregar tracks.json: ${error.message}`
  }

  await renderTracks()
  await renderStorage()
  renderNowPlaying()
}

void boot()
