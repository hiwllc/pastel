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
import type { LibraryTrack } from '../../shared/library'
import { buildMediaUrl } from '../../shared/player'
import { shuffledFrom } from '../../shared/shuffle'
import { loadLastTrack, saveLastTrack } from './last-track-storage'
import { useLibrary } from './library-context'
import { loadShuffle, saveShuffle } from './shuffle-storage'

export type PlaySource = {
  id: number
  name: string
  queue: Array<LibraryTrack>
}

type PlayerContextValue = {
  currentTrack: LibraryTrack | null
  isPlaying: boolean
  currentTime: number
  duration: number
  volume: number
  error: string | null
  sourcePlaylist: { id: number; name: string } | null
  // true quando a fila acabou e o player seguiu sozinho com recomendações
  isAutoplay: boolean
  play: (track: LibraryTrack, source?: PlaySource | null) => void
  togglePlay: () => void
  seek: (time: number) => void
  setVolume: (volume: number) => void
  skipNext: () => void
  skipPrevious: () => void
  toggleCurrentTrackLiked: () => Promise<void>
  isShuffle: boolean
  toggleShuffle: () => void
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

// Quantas das últimas faixas tocadas guiam a próxima recomendação
const RECOMMENDATION_SEED_SIZE = 5
// Histórico da sessão que nunca é recomendado de novo
const SESSION_HISTORY_LIMIT = 200

type StartTrackOptions = {
  sourcePlaylist: { id: number; name: string } | null
  // null = navega pela lista da Biblioteca (useLibrary().tracks) ao vivo
  queue: Array<LibraryTrack> | null
  isAutoplay: boolean
}

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { tracks, toggleLiked, subscribeLikedChange } = useLibrary()
  const audioRef = useRef<HTMLAudioElement | null>(null)

  if (!audioRef.current) {
    audioRef.current = new Audio()
  }

  const [currentTrack, setCurrentTrack] = useState<LibraryTrack | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [volume, setVolumeState] = useState(1)
  const [error, setError] = useState<string | null>(null)
  const [sourcePlaylist, setSourcePlaylist] = useState<{
    id: number
    name: string
  } | null>(null)
  const pendingRestoreTimeRef = useRef<number | null>(null)
  const hasStartedPlaybackRef = useRef(false)
  const playlistQueueRef = useRef<Array<LibraryTrack> | null>(null)
  const [isAutoplay, setIsAutoplay] = useState(false)
  const sessionHistoryRef = useRef<Array<number>>([])
  const currentTrackIdRef = useRef<number | null>(null)
  const [isShuffle, setIsShuffle] = useState(loadShuffle)
  // Ids na ordem embaralhada da fila atual. null = ainda não sorteada (é
  // sorteada no primeiro skip, a partir da faixa tocando) ou aleatório desligado
  const shuffleOrderRef = useRef<Array<number> | null>(null)

  // Começa uma faixa nova (nunca o toggle de pause/resume da mesma faixa)
  const startTrack = useCallback(
    (track: LibraryTrack, options: StartTrackOptions) => {
      const audio = audioRef.current

      if (!audio) {
        return
      }

      hasStartedPlaybackRef.current = true
      currentTrackIdRef.current = track.id
      sessionHistoryRef.current = [
        ...sessionHistoryRef.current.filter((id) => id !== track.id),
        track.id,
      ].slice(-SESSION_HISTORY_LIMIT)

      setError(null)
      setCurrentTrack(track)
      setSourcePlaylist(options.sourcePlaylist)
      setIsAutoplay(options.isAutoplay)
      playlistQueueRef.current = options.queue
      audio.src = buildMediaUrl(track.id)
      void audio.play().catch(() => {})
      void window.api.library.recordPlay(track.id).catch(() => {})
      saveLastTrack({ trackId: track.id, currentTime: 0 })
    },
    [],
  )

  const play = useCallback(
    (track: LibraryTrack, source: PlaySource | null = null) => {
      const audio = audioRef.current

      if (!audio) {
        return
      }

      hasStartedPlaybackRef.current = true

      if (currentTrack?.id === track.id) {
        if (audio.paused) {
          void audio.play().catch(() => {})
        } else {
          audio.pause()
        }
        return
      }

      // Fila nova (outra playlist/biblioteca): sorteia de novo no próximo skip
      shuffleOrderRef.current = null
      startTrack(track, {
        sourcePlaylist: source ? { id: source.id, name: source.name } : null,
        queue: source ? source.queue : null,
        isAutoplay: false,
      })
    },
    [currentTrack, startTrack],
  )

  const togglePlay = useCallback(() => {
    const audio = audioRef.current

    if (!audio || !currentTrack) {
      return
    }

    if (audio.paused) {
      void audio.play().catch(() => {})
    } else {
      audio.pause()
    }
  }, [currentTrack])

  const seek = useCallback((time: number) => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    audio.currentTime = time
    setCurrentTime(time)
  }, [])

  const setVolume = useCallback((value: number) => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    const clamped = Math.min(1, Math.max(0, value))
    audio.volume = clamped
    setVolumeState(clamped)
  }, [])

  // Fila acabou: pede uma recomendação baseada no que tocou por último e
  // segue tocando, acrescentando a faixa ao fim da fila (assim "anterior"
  // ainda volta pelas faixas da playlist/biblioteca)
  const playRecommendation = useCallback(
    async (queue: Array<LibraryTrack>) => {
      const startedFromTrackId = currentTrackIdRef.current
      const history = sessionHistoryRef.current
      const seedTrackIds = history.slice(-RECOMMENDATION_SEED_SIZE)

      try {
        const next = await window.api.library.recommendNext({
          seedTrackIds,
          excludeTrackIds: [
            ...new Set([...history, ...queue.map((track) => track.id)]),
          ],
        })

        // O usuário escolheu outra faixa enquanto a recomendação era buscada
        if (!next || currentTrackIdRef.current !== startedFromTrackId) {
          return
        }

        startTrack(next, {
          sourcePlaylist: null,
          queue: [...queue, next],
          isAutoplay: true,
        })
      } catch {
        // best-effort — sem recomendação, o player só para no fim da fila
      }
    },
    [startTrack],
  )

  // Próxima/anterior na ordem embaralhada. Sorteia (a partir da faixa atual)
  // quando ainda não há ordem ou quando a faixa atual não está nela — ex.: a
  // Biblioteca carregou mais páginas e a fila mudou
  const shuffleTarget = useCallback(
    (
      queue: Array<LibraryTrack>,
      currentId: number,
      direction: 1 | -1,
    ): LibraryTrack | undefined => {
      let order = shuffleOrderRef.current
      if (!order?.includes(currentId)) {
        const index = queue.findIndex((track) => track.id === currentId)
        if (index === -1) {
          return undefined
        }
        order = shuffledFrom(
          queue.map((track) => track.id),
          index,
        )
        shuffleOrderRef.current = order
      }
      const targetId = order[order.indexOf(currentId) + direction]
      return queue.find((track) => track.id === targetId)
    },
    [],
  )

  const toggleShuffle = useCallback(() => {
    setIsShuffle((enabled) => {
      saveShuffle(!enabled)
      return !enabled
    })
    // Ligando: sorteia a partir da faixa atual no próximo skip. Desligando:
    // segue a ordem original a partir dela
    shuffleOrderRef.current = null
  }, [])

  const skipBy = useCallback(
    (direction: 1 | -1) => {
      if (!currentTrack) {
        return
      }

      const queue = playlistQueueRef.current ?? tracks
      const target =
        // Nas recomendações (fila já acabou) o aleatório não se aplica
        isShuffle && !isAutoplay
          ? shuffleTarget(queue, currentTrack.id, direction)
          : queue[
              queue.findIndex((track) => track.id === currentTrack.id) +
                direction
            ]

      if (target) {
        startTrack(target, {
          sourcePlaylist,
          queue: playlistQueueRef.current,
          isAutoplay,
        })
        return
      }

      if (direction === 1) {
        void playRecommendation(queue)
      }
    },
    [
      tracks,
      currentTrack,
      startTrack,
      sourcePlaylist,
      isAutoplay,
      isShuffle,
      shuffleTarget,
      playRecommendation,
    ],
  )

  const skipNext = useCallback(() => skipBy(1), [skipBy])
  const skipPrevious = useCallback(() => skipBy(-1), [skipBy])

  const toggleCurrentTrackLiked = useCallback(async () => {
    if (!currentTrack) {
      return
    }

    // currentTrack.likedAt é sincronizado pela inscrição em subscribeLikedChange abaixo
    await toggleLiked(currentTrack.id)
  }, [currentTrack, toggleLiked])

  // O player guarda sua própria cópia da faixa atual (separada das listas das
  // páginas), então precisa ouvir likes feitos em qualquer lugar do app
  useEffect(
    () =>
      subscribeLikedChange(({ id, likedAt }) => {
        setCurrentTrack((current) =>
          current && current.id === id ? { ...current, likedAt } : current,
        )
      }),
    [subscribeLikedChange],
  )

  useEffect(() => {
    const saved = loadLastTrack()

    if (!saved) {
      return
    }

    window.api.library
      .getTrack(saved.trackId)
      .then((track) => {
        const audio = audioRef.current

        if (!track || !audio || hasStartedPlaybackRef.current) {
          return
        }

        pendingRestoreTimeRef.current = saved.currentTime
        currentTrackIdRef.current = track.id
        sessionHistoryRef.current = [track.id]
        setCurrentTrack(track)
        audio.src = buildMediaUrl(track.id)
      })
      .catch(() => {})
  }, [])

  useEffect(() => {
    window.api.player.notifyStateChanged({
      currentTrackTitle: currentTrack?.title ?? null,
      currentTrackId: currentTrack?.id ?? null,
      isPlaying,
    })
  }, [currentTrack, isPlaying])

  useEffect(() => {
    const unsubscribe = window.api.player.onCommand((command) => {
      if (command === 'togglePlay') {
        togglePlay()
      } else if (command === 'skipNext') {
        skipNext()
      } else if (command === 'skipPrevious') {
        skipPrevious()
      }
    })

    return unsubscribe
  }, [togglePlay, skipNext, skipPrevious])

  useEffect(() => {
    navigator.mediaSession.setActionHandler('previoustrack', skipPrevious)
    navigator.mediaSession.setActionHandler('nexttrack', skipNext)
    navigator.mediaSession.setActionHandler('play', () => {
      void audioRef.current?.play().catch(() => {})
    })
    navigator.mediaSession.setActionHandler('pause', () => {
      audioRef.current?.pause()
    })

    return () => {
      navigator.mediaSession.setActionHandler('previoustrack', null)
      navigator.mediaSession.setActionHandler('nexttrack', null)
      navigator.mediaSession.setActionHandler('play', null)
      navigator.mediaSession.setActionHandler('pause', null)
    }
  }, [skipNext, skipPrevious])

  useEffect(() => {
    if (!currentTrack) {
      navigator.mediaSession.metadata = null
      return
    }

    navigator.mediaSession.metadata = new MediaMetadata({
      title: currentTrack.title,
      artist: currentTrack.artist,
      artwork: currentTrack.coverUrl ? [{ src: currentTrack.coverUrl }] : [],
    })
  }, [currentTrack])

  useEffect(() => {
    const audio = audioRef.current

    if (!audio) {
      return
    }

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime)
    const handleLoadedMetadata = () => {
      setDuration(audio.duration)

      if (pendingRestoreTimeRef.current !== null) {
        audio.currentTime = pendingRestoreTimeRef.current
        setCurrentTime(pendingRestoreTimeRef.current)
        pendingRestoreTimeRef.current = null
      }
    }
    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => {
      setIsPlaying(false)

      if (currentTrack) {
        saveLastTrack({
          trackId: currentTrack.id,
          currentTime: audio.currentTime,
        })
      }
    }
    const handleError = () =>
      setError('Não foi possível reproduzir essa faixa.')
    const handleEnded = () => skipNext()

    audio.addEventListener('timeupdate', handleTimeUpdate)
    audio.addEventListener('loadedmetadata', handleLoadedMetadata)
    audio.addEventListener('play', handlePlay)
    audio.addEventListener('pause', handlePause)
    audio.addEventListener('error', handleError)
    audio.addEventListener('ended', handleEnded)

    return () => {
      audio.removeEventListener('timeupdate', handleTimeUpdate)
      audio.removeEventListener('loadedmetadata', handleLoadedMetadata)
      audio.removeEventListener('play', handlePlay)
      audio.removeEventListener('pause', handlePause)
      audio.removeEventListener('error', handleError)
      audio.removeEventListener('ended', handleEnded)
    }
  }, [skipNext, currentTrack])

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      error,
      sourcePlaylist,
      isAutoplay,
      play,
      togglePlay,
      seek,
      setVolume,
      skipNext,
      skipPrevious,
      toggleCurrentTrackLiked,
      isShuffle,
      toggleShuffle,
    }),
    [
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      error,
      sourcePlaylist,
      isAutoplay,
      play,
      togglePlay,
      seek,
      setVolume,
      skipNext,
      skipPrevious,
      toggleCurrentTrackLiked,
      isShuffle,
      toggleShuffle,
    ],
  )

  return (
    <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>
  )
}

export function usePlayer(): PlayerContextValue {
  const context = useContext(PlayerContext)

  if (!context) {
    throw new Error('usePlayer must be used within a PlayerProvider')
  }

  return context
}
