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
import type {
  LibraryScanProgress,
  LibraryToggleLikedResult,
  LibraryTrack,
} from '../../shared/library'

const PAGE_SIZE = 50
const SCAN_REFRESH_THROTTLE_MS = 400
const SEARCH_DEBOUNCE_MS = 300

type LibraryContextValue = {
  tracks: Array<LibraryTrack>
  total: number
  hasAnyTracks: boolean
  hasMore: boolean
  isLoading: boolean
  isLoadingMore: boolean
  isScanning: boolean
  isResetting: boolean
  scanProgress: LibraryScanProgress | null
  search: string
  setSearch: (value: string) => void
  error: string | null
  loadMore: () => Promise<void>
  scan: () => Promise<void>
  reset: () => Promise<void>
  deleteTrack: (id: number) => Promise<void>
  toggleLiked: (id: number) => Promise<LibraryToggleLikedResult | null>
}

const LibraryContext = createContext<LibraryContextValue | null>(null)

export function LibraryProvider({ children }: { children: ReactNode }) {
  const [tracks, setTracks] = useState<Array<LibraryTrack>>([])
  const [total, setTotal] = useState(0)
  const [hasAnyTracks, setHasAnyTracks] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [isScanning, setIsScanning] = useState(false)
  const [isResetting, setIsResetting] = useState(false)
  const [scanProgress, setScanProgress] = useState<LibraryScanProgress | null>(
    null,
  )
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [error, setError] = useState<string | null>(null)
  const lastRefreshRef = useRef(0)

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search)
    }, SEARCH_DEBOUNCE_MS)

    return () => clearTimeout(timeout)
  }, [search])

  const refreshHasAnyTracks = useCallback(async () => {
    try {
      const result = await window.api.library.list({ limit: 1, offset: 0 })
      setHasAnyTracks(result.total > 0)
    } catch {
      // best-effort — keeps the previous value on failure
    }
  }, [])

  useEffect(() => {
    void refreshHasAnyTracks()
  }, [refreshHasAnyTracks])

  const loadFirstPage = useCallback(async () => {
    try {
      setError(null)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: 0,
        search: debouncedSearch || undefined,
      })
      setTracks(result.tracks)
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar sua biblioteca.')
    } finally {
      setIsLoading(false)
    }
  }, [debouncedSearch])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  const loadMore = useCallback(async () => {
    try {
      setIsLoadingMore(true)
      setError(null)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: tracks.length,
        search: debouncedSearch || undefined,
      })
      setTracks((current) => [...current, ...result.tracks])
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar mais músicas.')
    } finally {
      setIsLoadingMore(false)
    }
  }, [tracks.length, debouncedSearch])

  const scan = useCallback(async () => {
    setIsScanning(true)
    setError(null)
    setScanProgress(null)
    lastRefreshRef.current = 0

    const unsubscribe = window.api.library.onScanProgress((progress) => {
      setScanProgress(progress)

      const now = Date.now()

      if (now - lastRefreshRef.current > SCAN_REFRESH_THROTTLE_MS) {
        lastRefreshRef.current = now
        void loadFirstPage()
      }
    })

    try {
      const result = await window.api.library.scan()

      if (!result.cancelled) {
        await loadFirstPage()
        await refreshHasAnyTracks()

        if (result.failed > 0) {
          setError(
            `${result.failed} arquivo(s) não puderam ser lidos durante a importação.`,
          )
        }
      }
    } catch {
      setError('Não foi possível indexar essa pasta.')
    } finally {
      unsubscribe()
      setIsScanning(false)
      setScanProgress(null)
    }
  }, [loadFirstPage, refreshHasAnyTracks])

  const reset = useCallback(async () => {
    try {
      setIsResetting(true)
      setError(null)
      const result = await window.api.library.reset()

      if (result.confirmed) {
        await loadFirstPage()
        setHasAnyTracks(false)
      }
    } catch {
      setError('Não foi possível resetar o aplicativo.')
    } finally {
      setIsResetting(false)
    }
  }, [loadFirstPage])

  const deleteTrack = useCallback(
    async (id: number) => {
      try {
        setError(null)
        const result = await window.api.library.deleteTrack(id)

        if (result.deleted) {
          setTracks((current) => current.filter((track) => track.id !== id))
          setTotal((current) => Math.max(0, current - 1))
          await refreshHasAnyTracks()
        }
      } catch {
        setError('Não foi possível remover a faixa.')
      }
    },
    [refreshHasAnyTracks],
  )

  const toggleLiked = useCallback(async (id: number) => {
    try {
      setError(null)
      const result = await window.api.library.toggleLiked(id)
      setTracks((current) =>
        current.map((track) =>
          track.id === id ? { ...track, likedAt: result.likedAt } : track,
        ),
      )
      return result
    } catch {
      setError('Não foi possível atualizar os favoritos.')
      return null
    }
  }, [])

  const value = useMemo<LibraryContextValue>(
    () => ({
      tracks,
      total,
      hasAnyTracks,
      hasMore: tracks.length < total,
      isLoading,
      isLoadingMore,
      isScanning,
      isResetting,
      scanProgress,
      search,
      setSearch,
      error,
      loadMore,
      scan,
      reset,
      deleteTrack,
      toggleLiked,
    }),
    [
      tracks,
      total,
      hasAnyTracks,
      isLoading,
      isLoadingMore,
      isScanning,
      isResetting,
      scanProgress,
      search,
      error,
      loadMore,
      scan,
      reset,
      deleteTrack,
      toggleLiked,
    ],
  )

  return (
    <LibraryContext.Provider value={value}>{children}</LibraryContext.Provider>
  )
}

export function useLibrary(): LibraryContextValue {
  const context = useContext(LibraryContext)

  if (!context) {
    throw new Error('useLibrary must be used within a LibraryProvider')
  }

  return context
}
