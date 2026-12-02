import type { CloudTrack } from '@pastel/shared'
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useDownloads } from './downloads-context'
import { useLibrary } from './library-context'
import {
  createStreamUrlCache,
  loadShuffle,
  nextIndex,
  previousTarget,
  saveShuffle,
  shuffledFrom,
} from './queue'
import { useSession } from './session-context'

export type PlaySource =
  | { kind: 'library' }
  | { kind: 'playlist'; id: string; name: string }

type PlayerContextValue = {
  current: CloudTrack | null
  queue: Array<CloudTrack>
  source: PlaySource | null
  isPlaying: boolean
  isLoading: boolean
  currentTime: number
  duration: number
  error: string | null
  play: (queue: Array<CloudTrack>, index: number, source: PlaySource) => void
  toggle: () => void
  next: () => void
  previous: () => void
  seek: (seconds: number) => void
  shuffle: boolean
  toggleShuffle: () => void
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

const hasMediaSession = () => 'mediaSession' in navigator

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { api } = useSession()
  const { coverCache, markPlayed } = useLibrary()
  const markPlayedRef = useRef(markPlayed)
  markPlayedRef.current = markPlayed
  const { localUrl } = useDownloads()
  // Por ref: o cache de URLs é criado uma vez e precisa da versão atual
  const localUrlRef = useRef(localUrl)
  localUrlRef.current = localUrl
  const audioRef = useRef<HTMLAudioElement>(null)

  const [queue, setQueue] = useState<Array<CloudTrack>>([])
  const [index, setIndex] = useState(-1)
  const [source, setSource] = useState<PlaySource | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [shuffle, setShuffle] = useState(loadShuffle)
  const shuffleRef = useRef(shuffle)
  shuffleRef.current = shuffle
  // A fila na ordem de onde veio (playlist/biblioteca): é pra ela que se volta
  // ao desligar o aleatório. `queue` é a ordem que está tocando
  const originalQueueRef = useRef<Array<CloudTrack>>([])

  // Os handlers do <audio> e da Media Session são registrados uma vez e leem
  // a fila por ref (sem isso, fechariam sobre a fila do primeiro render)
  const queueRef = useRef(queue)
  const indexRef = useRef(index)
  queueRef.current = queue
  indexRef.current = index
  // Uma recuperação de URL vencida por faixa, pra não entrar em loop
  const retriedRef = useRef<string | null>(null)
  // Uma reprodução por vez que a faixa começa (pausar/retomar e travar no meio
  // disparam "playing" de novo)
  const playRecordedRef = useRef(false)

  const urls = useMemo(
    () =>
      createStreamUrlCache({
        // Baixada pra offline: toca do celular (blob:, não vence), sem rede
        fetchUrl: async (trackId) => {
          const local = await localUrlRef.current('audio', trackId)
          if (local) {
            return { url: local, expiresAt: Number.POSITIVE_INFINITY }
          }
          if (!api) throw new Error('Sem sessão')
          return api.streamUrl(trackId)
        },
      }),
    [api],
  )

  const prefetchNext = useCallback(
    (list: Array<CloudTrack>, at: number) => {
      const following = nextIndex(at, list.length)
      if (following !== null) {
        void urls.get(list[following].id).catch(() => {})
      }
    },
    [urls],
  )

  // Troca de faixa. Se a URL já está no cache, é síncrono: essencial no
  // "ended" com a tela bloqueada, quando o iOS não espera a rede
  const startAt = useCallback(
    (list: Array<CloudTrack>, at: number) => {
      const audio = audioRef.current
      const track = list[at]
      if (!audio || !track) return

      // Já no ref: o .then da URL e o próximo "ended" leem antes do render
      indexRef.current = at
      setIndex(at)
      setError(null)
      setCurrentTime(0)
      setDuration(track.durationMs ? track.durationMs / 1000 : 0)
      retriedRef.current = null

      const begin = (url: string) => {
        audio.src = url
        playRecordedRef.current = false
        void audio.play().catch(() => {
          // Autoplay barrado (sem gesto do usuário): fica pausado, pronto
          setIsPlaying(false)
        })
        prefetchNext(list, at)
      }

      const cached = urls.peek(track.id)
      if (cached) {
        begin(cached)
        return
      }
      setIsLoading(true)
      urls
        .get(track.id)
        .then((url) => {
          // O usuário pode ter trocado de faixa enquanto a URL chegava
          if (queueRef.current[indexRef.current]?.id === track.id) {
            begin(url)
          }
        })
        .catch(() => {
          setIsLoading(false)
          setError('Sem conexão: não deu pra carregar essa faixa.')
        })
    },
    [urls, prefetchNext],
  )

  const play = useCallback(
    (list: Array<CloudTrack>, at: number, from: PlaySource) => {
      // Tocar a faixa que já está tocando = pausar/retomar
      const audio = audioRef.current
      const sameTrack = queueRef.current[indexRef.current]?.id === list[at]?.id
      if (audio && sameTrack && audio.src) {
        if (audio.paused) void audio.play()
        else audio.pause()
        return
      }
      originalQueueRef.current = list
      const order = shuffleRef.current ? shuffledFrom(list, at) : list
      const start = shuffleRef.current ? 0 : at
      setQueue(order)
      queueRef.current = order
      setSource(from)
      startAt(order, start)
    },
    [startAt],
  )

  // Troca a ordem sem interromper a faixa atual: ligando, ela vira a primeira
  // da ordem embaralhada; desligando, segue a ordem original a partir dela
  const toggleShuffle = useCallback(() => {
    const enabled = !shuffleRef.current
    shuffleRef.current = enabled
    setShuffle(enabled)
    saveShuffle(enabled)

    const original = originalQueueRef.current
    const current = queueRef.current[indexRef.current]
    if (!current) return
    const originalIndex = original.findIndex((track) => track.id === current.id)
    if (originalIndex === -1) return

    const order = enabled ? shuffledFrom(original, originalIndex) : original
    const at = enabled ? 0 : originalIndex
    queueRef.current = order
    indexRef.current = at
    setQueue(order)
    setIndex(at)
    // A próxima mudou: pré-carrega a nova pro "ended" com a tela bloqueada
    prefetchNext(order, at)
  }, [prefetchNext])

  const toggle = useCallback(() => {
    const audio = audioRef.current
    if (!audio?.src) return
    if (audio.paused) void audio.play()
    else audio.pause()
  }, [])

  const next = useCallback(() => {
    const following = nextIndex(indexRef.current, queueRef.current.length)
    if (following !== null) {
      startAt(queueRef.current, following)
    }
  }, [startAt])

  const previous = useCallback(() => {
    const audio = audioRef.current
    if (!audio) return
    const target = previousTarget(indexRef.current, audio.currentTime)
    if (target.kind === 'restart') {
      audio.currentTime = 0
    } else {
      startAt(queueRef.current, target.index)
    }
  }, [startAt])

  const seek = useCallback((seconds: number) => {
    const audio = audioRef.current
    if (audio && Number.isFinite(seconds)) {
      audio.currentTime = seconds
    }
  }, [])

  // Eventos do <audio>: o estado da tela segue o elemento de verdade
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return

    const updatePosition = () => {
      if (
        hasMediaSession() &&
        navigator.mediaSession.setPositionState &&
        Number.isFinite(audio.duration) &&
        audio.duration > 0
      ) {
        navigator.mediaSession.setPositionState({
          duration: audio.duration,
          position: Math.min(audio.currentTime, audio.duration),
          playbackRate: audio.playbackRate,
        })
      }
    }

    const handlers: Record<string, () => void> = {
      play: () => setIsPlaying(true),
      playing: () => {
        setIsLoading(false)
        const track = queueRef.current[indexRef.current]
        if (track && !playRecordedRef.current) {
          playRecordedRef.current = true
          markPlayedRef.current(track.id)
        }
      },
      pause: () => {
        setIsPlaying(false)
        updatePosition()
      },
      waiting: () => setIsLoading(true),
      timeupdate: () => setCurrentTime(audio.currentTime),
      loadedmetadata: () => {
        if (Number.isFinite(audio.duration)) setDuration(audio.duration)
        updatePosition()
      },
      seeked: updatePosition,
      ended: () => {
        const following = nextIndex(indexRef.current, queueRef.current.length)
        if (following === null) {
          setIsPlaying(false)
        } else {
          startAt(queueRef.current, following)
        }
      },
      error: () => {
        // Provável URL assinada vencida (app pausado por horas): pede outra
        // uma vez e continua de onde estava
        const track = queueRef.current[indexRef.current]
        if (!track || retriedRef.current === track.id) {
          setIsLoading(false)
          setError('Não deu pra tocar essa faixa.')
          return
        }
        retriedRef.current = track.id
        const resumeAt = audio.currentTime
        urls
          .get(track.id, { force: true })
          .then((url) => {
            audio.src = url
            audio.currentTime = resumeAt
            return audio.play()
          })
          .catch(() => {
            setIsLoading(false)
            setError('Não deu pra tocar essa faixa.')
          })
      },
    }

    for (const [event, handler] of Object.entries(handlers)) {
      audio.addEventListener(event, handler)
    }
    return () => {
      for (const [event, handler] of Object.entries(handlers)) {
        audio.removeEventListener(event, handler)
      }
    }
  }, [startAt, urls])

  // Controles da tela bloqueada / central de controle. Dois cuidados, os dois
  // por causa do iOS (o protótipo da fase 0 mostrava ±10 s):
  // 1. seekbackward/seekforward explicitamente null: com eles registrados (ou
  //    deixados pro navegador decidir) o iOS troca anterior/próxima por ±10 s
  // 2. registrar de novo a cada faixa que começa a tocar: o iOS monta os
  //    controles quando o áudio começa e ignora o que foi registrado antes
  const actionsRef = useRef({ next, previous, seek })
  actionsRef.current = { next, previous, seek }

  const registerMediaActions = useCallback(() => {
    if (!hasMediaSession()) return
    const actions: Array<
      [MediaSessionAction, MediaSessionActionHandler | null]
    > = [
      ['play', () => void audioRef.current?.play()],
      ['pause', () => audioRef.current?.pause()],
      ['previoustrack', () => actionsRef.current.previous()],
      ['nexttrack', () => actionsRef.current.next()],
      ['seekto', (details) => actionsRef.current.seek(details.seekTime ?? 0)],
      ['seekbackward', null],
      ['seekforward', null],
    ]
    for (const [action, handler] of actions) {
      try {
        navigator.mediaSession.setActionHandler(action, handler)
      } catch {
        // Ação não suportada neste navegador
      }
    }
  }, [])

  useEffect(() => {
    registerMediaActions()
    const audio = audioRef.current
    audio?.addEventListener('playing', registerMediaActions)
    return () => audio?.removeEventListener('playing', registerMediaActions)
  }, [registerMediaActions])

  const current = index >= 0 ? (queue[index] ?? null) : null

  // Título, artista e capa na tela bloqueada
  useEffect(() => {
    if (!hasMediaSession() || !current) return
    const metadata = new MediaMetadata({
      title: current.title,
      artist: current.artist,
      album: current.album ?? '',
    })
    navigator.mediaSession.metadata = metadata
    registerMediaActions()
    if (current.hasCover) {
      // Online, a URL assinada (a tela bloqueada carrega melhor que blob:);
      // offline, a capa baixada
      const coverUrl = navigator.onLine
        ? coverCache?.get(current.id)
        : localUrl('cover', current.id)
      void coverUrl?.then((url) => {
        if (url && navigator.mediaSession.metadata === metadata) {
          metadata.artwork = [{ src: url, sizes: '512x512' }]
        }
      })
    }
  }, [current, coverCache, localUrl, registerMediaActions])

  useEffect(() => {
    if (hasMediaSession()) {
      navigator.mediaSession.playbackState = current
        ? isPlaying
          ? 'playing'
          : 'paused'
        : 'none'
    }
  }, [current, isPlaying])

  const value = useMemo(
    () => ({
      current,
      queue,
      source,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      error,
      play,
      toggle,
      next,
      previous,
      seek,
      shuffle,
      toggleShuffle,
    }),
    [
      current,
      queue,
      source,
      isPlaying,
      isLoading,
      currentTime,
      duration,
      error,
      play,
      toggle,
      next,
      previous,
      seek,
      shuffle,
      toggleShuffle,
    ],
  )

  return (
    <PlayerContext.Provider value={value}>
      {children}
      {/* biome-ignore lint/a11y/useMediaCaption: música, não há legenda */}
      <audio ref={audioRef} preload="auto" />
    </PlayerContext.Provider>
  )
}

export function usePlayer() {
  const context = useContext(PlayerContext)
  if (!context) {
    throw new Error('usePlayer precisa estar dentro de <PlayerProvider>')
  }
  return context
}
