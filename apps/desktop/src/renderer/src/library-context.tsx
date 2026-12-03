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
  LibraryGenre,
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
  // Gênero selecionado no filtro da Biblioteca (null = todos)
  genre: string | null
  setGenre: (value: string | null) => void
  genres: Array<LibraryGenre>
  error: string | null
  scanFailedPaths: Array<string>
  loadMore: () => Promise<void>
  scan: () => Promise<void>
  reset: () => Promise<void>
  deleteTrack: (id: number) => Promise<void>
  toggleLiked: (id: number) => Promise<LibraryToggleLikedResult | null>
  subscribeLikedChange: (listener: LikedChangeListener) => () => void
}

export type LikedChange = {
  id: number
  likedAt: number | null
}

type LikedChangeListener = (change: LikedChange) => void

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
  const [genre, setGenre] = useState<string | null>(null)
  const [genres, setGenres] = useState<Array<LibraryGenre>>([])
  const [error, setError] = useState<string | null>(null)
  const [scanFailedPaths, setScanFailedPaths] = useState<Array<string>>([])
  const lastRefreshRef = useRef(0)
  const loadedCountRef = useRef(0)
  loadedCountRef.current = tracks.length
  const likedListenersRef = useRef(new Set<LikedChangeListener>())

  const subscribeLikedChange = useCallback((listener: LikedChangeListener) => {
    likedListenersRef.current.add(listener)

    return () => {
      likedListenersRef.current.delete(listener)
    }
  }, [])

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

  const loadGenres = useCallback(async () => {
    try {
      setGenres(await window.api.library.listGenres())
    } catch {
      // best-effort — o filtro só some se a lista não carregar
    }
  }, [])

  useEffect(() => {
    void loadGenres()
  }, [loadGenres])

  const loadFirstPage = useCallback(async () => {
    try {
      setError(null)
      setScanFailedPaths([])
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: 0,
        search: debouncedSearch || undefined,
        genre: genre ?? undefined,
      })
      setTracks(result.tracks)
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar sua biblioteca.')
    } finally {
      setIsLoading(false)
    }
  }, [debouncedSearch, genre])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  // Rescan automático: atualiza a lista sem voltar pra primeira página. Pede as
  // carregadas + as novas, pra nenhuma que já estava na lista (e na fila do
  // player) sair dela. Falha em silêncio: a pessoa não pediu esse scan
  useEffect(() => {
    let isStale = false

    const unsubscribe = window.api.library.onRescanned(async (indexed) => {
      void refreshHasAnyTracks()
      void loadGenres()

      try {
        const result = await window.api.library.list({
          limit: Math.max(PAGE_SIZE, loadedCountRef.current + indexed),
          offset: 0,
          search: debouncedSearch || undefined,
          genre: genre ?? undefined,
        })

        // Busca ou gênero mudou no meio: a lista nova já veio atualizada
        if (!isStale) {
          setTracks(result.tracks)
          setTotal(result.total)
        }
      } catch {
        // best-effort
      }
    })

    return () => {
      isStale = true
      unsubscribe()
    }
  }, [debouncedSearch, genre, refreshHasAnyTracks, loadGenres])

  const loadMore = useCallback(async () => {
    try {
      setIsLoadingMore(true)
      setError(null)
      setScanFailedPaths([])
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: tracks.length,
        search: debouncedSearch || undefined,
        genre: genre ?? undefined,
      })
      setTracks((current) => [...current, ...result.tracks])
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar mais músicas.')
    } finally {
      setIsLoadingMore(false)
    }
  }, [tracks.length, debouncedSearch, genre])

  const scan = useCallback(async () => {
    setIsScanning(true)
    setError(null)
    setScanFailedPaths([])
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
        await loadGenres()

        if (result.failed > 0) {
          setError(
            `${result.failed} arquivo(s) não puderam ser lidos durante a importação.`,
          )
          setScanFailedPaths(result.failedPaths)
        }
      }
    } catch {
      setError('Não foi possível indexar essa pasta.')
    } finally {
      unsubscribe()
      setIsScanning(false)
      setScanProgress(null)
    }
  }, [loadFirstPage, refreshHasAnyTracks, loadGenres])

  const reset = useCallback(async () => {
    try {
      setIsResetting(true)
      setError(null)
      setScanFailedPaths([])
      const result = await window.api.library.reset()

      if (result.confirmed) {
        setGenre(null)
        setGenres([])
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
        setScanFailedPaths([])
        const result = await window.api.library.deleteTrack(id)

        if (result.deleted) {
          setTracks((current) => current.filter((track) => track.id !== id))
          setTotal((current) => Math.max(0, current - 1))
          await refreshHasAnyTracks()
          await loadGenres()
        }
      } catch {
        setError('Não foi possível remover a faixa.')
      }
    },
    [refreshHasAnyTracks, loadGenres],
  )

  const toggleLiked = useCallback(async (id: number) => {
    try {
      setError(null)
      setScanFailedPaths([])
      const result = await window.api.library.toggleLiked(id)
      setTracks((current) =>
        current.map((track) =>
          track.id === id ? { ...track, likedAt: result.likedAt } : track,
        ),
      )

      for (const listener of likedListenersRef.current) {
        listener({ id, likedAt: result.likedAt })
      }

      return result
    } catch {
      setError('Não foi possível atualizar os favoritos.')
      return null
    }
  }, [])

  // Curtidas feitas no celular: mesmo caminho das feitas aqui
  useEffect(
    () =>
      window.api.library.onActivityChanged(({ likes }) => {
        if (likes.length === 0) {
          return
        }
        const likedById = new Map(likes.map((like) => [like.id, like.likedAt]))
        setTracks((current) =>
          current.map((track) => {
            const likedAt = likedById.get(track.id)
            return likedAt === undefined ? track : { ...track, likedAt }
          }),
        )
        for (const like of likes) {
          for (const listener of likedListenersRef.current) {
            listener(like)
          }
        }
      }),
    [],
  )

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
      genre,
      setGenre,
      genres,
      error,
      scanFailedPaths,
      loadMore,
      scan,
      reset,
      deleteTrack,
      toggleLiked,
      subscribeLikedChange,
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
      genre,
      genres,
      error,
      scanFailedPaths,
      loadMore,
      scan,
      reset,
      deleteTrack,
      toggleLiked,
      subscribeLikedChange,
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
