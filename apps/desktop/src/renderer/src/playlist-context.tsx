import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type { PlaylistWithCount } from '../../shared/playlist'

type PlaylistContextValue = {
  playlists: Array<PlaylistWithCount>
  isLoading: boolean
  error: string | null
  loadPlaylists: () => Promise<void>
  createPlaylist: (name: string) => Promise<PlaylistWithCount | null>
  renamePlaylist: (id: number, name: string) => Promise<void>
  deletePlaylist: (id: number) => Promise<void>
  addTrackToPlaylist: (playlistId: number, trackId: number) => Promise<void>
  removeTrackFromPlaylist: (
    playlistId: number,
    trackId: number,
  ) => Promise<void>
  reorderPlaylistTracks: (
    playlistId: number,
    orderedTrackIds: Array<number>,
  ) => Promise<void>
}

const PlaylistContext = createContext<PlaylistContextValue | null>(null)

export function PlaylistProvider({ children }: { children: ReactNode }) {
  const [playlists, setPlaylists] = useState<Array<PlaylistWithCount>>([])
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const loadPlaylists = useCallback(async () => {
    try {
      setError(null)
      const result = await window.api.playlist.list()
      setPlaylists(result)
    } catch {
      setError('Não foi possível carregar as playlists.')
    } finally {
      setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadPlaylists()
  }, [loadPlaylists])

  const createPlaylist = useCallback(async (name: string) => {
    try {
      setError(null)
      const playlist = await window.api.playlist.create(name)
      setPlaylists((current) => [...current, playlist])
      return playlist
    } catch {
      setError('Não foi possível criar a playlist.')
      return null
    }
  }, [])

  const renamePlaylist = useCallback(async (id: number, name: string) => {
    try {
      setError(null)
      await window.api.playlist.rename(id, name)
      setPlaylists((current) =>
        current.map((playlist) =>
          playlist.id === id ? { ...playlist, name } : playlist,
        ),
      )
    } catch {
      setError('Não foi possível renomear a playlist.')
    }
  }, [])

  const deletePlaylist = useCallback(async (id: number) => {
    try {
      setError(null)
      await window.api.playlist.delete(id)
      setPlaylists((current) =>
        current.filter((playlist) => playlist.id !== id),
      )
    } catch {
      setError('Não foi possível excluir a playlist.')
    }
  }, [])

  const addTrackToPlaylist = useCallback(
    async (playlistId: number, trackId: number) => {
      try {
        setError(null)
        await window.api.playlist.addTrack(playlistId, trackId)
        setPlaylists((current) =>
          current.map((playlist) =>
            playlist.id === playlistId
              ? { ...playlist, trackCount: playlist.trackCount + 1 }
              : playlist,
          ),
        )
      } catch {
        setError('Não foi possível adicionar a faixa à playlist.')
      }
    },
    [],
  )

  const removeTrackFromPlaylist = useCallback(
    async (playlistId: number, trackId: number) => {
      try {
        setError(null)
        await window.api.playlist.removeTrack(playlistId, trackId)
        setPlaylists((current) =>
          current.map((playlist) =>
            playlist.id === playlistId
              ? {
                  ...playlist,
                  trackCount: Math.max(0, playlist.trackCount - 1),
                }
              : playlist,
          ),
        )
      } catch {
        setError('Não foi possível remover a faixa da playlist.')
      }
    },
    [],
  )

  const reorderPlaylistTracks = useCallback(
    async (playlistId: number, orderedTrackIds: Array<number>) => {
      try {
        setError(null)
        await window.api.playlist.reorderTracks(playlistId, orderedTrackIds)
      } catch {
        setError('Não foi possível reordenar as faixas da playlist.')
      }
    },
    [],
  )

  const value = useMemo<PlaylistContextValue>(
    () => ({
      playlists,
      isLoading,
      error,
      loadPlaylists,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
    }),
    [
      playlists,
      isLoading,
      error,
      loadPlaylists,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      reorderPlaylistTracks,
    ],
  )

  return (
    <PlaylistContext.Provider value={value}>
      {children}
    </PlaylistContext.Provider>
  )
}

export function usePlaylists(): PlaylistContextValue {
  const context = useContext(PlaylistContext)

  if (!context) {
    throw new Error('usePlaylists must be used within a PlaylistProvider')
  }

  return context
}
