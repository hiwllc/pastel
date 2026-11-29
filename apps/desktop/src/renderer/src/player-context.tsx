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
import { useLibrary } from './library-context'

type PlayerContextValue = {
  currentTrack: LibraryTrack | null
  isPlaying: boolean
  currentTime: number
  duration: number
  volume: number
  error: string | null
  play: (track: LibraryTrack) => void
  togglePlay: () => void
  seek: (time: number) => void
  setVolume: (volume: number) => void
  skipNext: () => void
  skipPrevious: () => void
  toggleCurrentTrackLiked: () => Promise<void>
}

const PlayerContext = createContext<PlayerContextValue | null>(null)

export function PlayerProvider({ children }: { children: ReactNode }) {
  const { tracks, toggleLiked } = useLibrary()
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

  const play = useCallback(
    (track: LibraryTrack) => {
      const audio = audioRef.current

      if (!audio) {
        return
      }

      if (currentTrack?.id === track.id) {
        if (audio.paused) {
          void audio.play().catch(() => {})
        } else {
          audio.pause()
        }
        return
      }

      setError(null)
      setCurrentTrack(track)
      audio.src = buildMediaUrl(track.id)
      void audio.play().catch(() => {})
      void window.api.library.recordPlay(track.id).catch(() => {})
    },
    [currentTrack],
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

  const skipBy = useCallback(
    (direction: 1 | -1) => {
      if (!currentTrack) {
        return
      }

      const index = tracks.findIndex((track) => track.id === currentTrack.id)

      if (index === -1) {
        return
      }

      const target = tracks[index + direction]

      if (target) {
        play(target)
      }
    },
    [tracks, currentTrack, play],
  )

  const skipNext = useCallback(() => skipBy(1), [skipBy])
  const skipPrevious = useCallback(() => skipBy(-1), [skipBy])

  const toggleCurrentTrackLiked = useCallback(async () => {
    if (!currentTrack) {
      return
    }

    const result = await toggleLiked(currentTrack.id)

    if (result) {
      setCurrentTrack((current) =>
        current && current.id === currentTrack.id
          ? { ...current, likedAt: result.likedAt }
          : current,
      )
    }
  }, [currentTrack, toggleLiked])

  useEffect(() => {
    window.api.player.notifyStateChanged({
      currentTrackTitle: currentTrack?.title ?? null,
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
    const audio = audioRef.current

    if (!audio) {
      return
    }

    const handleTimeUpdate = () => setCurrentTime(audio.currentTime)
    const handleLoadedMetadata = () => setDuration(audio.duration)
    const handlePlay = () => setIsPlaying(true)
    const handlePause = () => setIsPlaying(false)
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
  }, [skipNext])

  const value = useMemo<PlayerContextValue>(
    () => ({
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      error,
      play,
      togglePlay,
      seek,
      setVolume,
      skipNext,
      skipPrevious,
      toggleCurrentTrackLiked,
    }),
    [
      currentTrack,
      isPlaying,
      currentTime,
      duration,
      volume,
      error,
      play,
      togglePlay,
      seek,
      setVolume,
      skipNext,
      skipPrevious,
      toggleCurrentTrackLiked,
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
