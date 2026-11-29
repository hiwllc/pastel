import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react'
import type {
  CloudConnection,
  CloudConnectParams,
  CloudPlaylistStatus,
  CloudTrackStatus,
} from '../../shared/cloud'

type CloudContextValue = {
  connection: CloudConnection | null
  isLoading: boolean
  statuses: Map<number, CloudTrackStatus>
  getStatus: (trackId: number) => CloudTrackStatus | null
  // Presente no mapa = playlist com a sincronização ligada
  playlistStatuses: Map<number, CloudPlaylistStatus>
  getPlaylistStatus: (playlistId: number) => CloudPlaylistStatus | null
  connect: (params: CloudConnectParams) => Promise<string | null>
  disconnect: () => Promise<void>
  enqueueTrack: (trackId: number) => Promise<void>
  removeTrack: (trackId: number) => Promise<void>
  syncPlaylist: (playlistId: number) => Promise<void>
  unsyncPlaylist: (playlistId: number) => Promise<void>
}

const CloudContext = createContext<CloudContextValue | null>(null)

// Aplica um push do main num Map de status (status null = sai do mapa)
function applyStatus<T extends { status: unknown }>(
  current: Map<number, T>,
  id: number,
  status: T,
): Map<number, T> {
  const next = new Map(current)
  if (status.status === null) {
    next.delete(id)
  } else {
    next.set(id, status)
  }
  return next
}

// Conexão com a nuvem + status de envio por faixa e por playlist.
// Instanciado uma vez em Layout; os status chegam do main via push
export function CloudProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<CloudConnection | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [statuses, setStatuses] = useState<Map<number, CloudTrackStatus>>(
    () => new Map(),
  )
  const [playlistStatuses, setPlaylistStatuses] = useState<
    Map<number, CloudPlaylistStatus>
  >(() => new Map())

  useEffect(() => {
    const unsubscribeTracks = window.api.cloud.onStatusChanged((status) => {
      setStatuses((current) => applyStatus(current, status.trackId, status))
    })
    const unsubscribePlaylists = window.api.cloud.onPlaylistStatusChanged(
      (status) => {
        setPlaylistStatuses((current) =>
          applyStatus(current, status.playlistId, status),
        )
      },
    )

    void Promise.all([
      window.api.cloud.getConnection(),
      window.api.cloud.listStatuses(),
      window.api.cloud.listPlaylistStatuses(),
    ])
      .then(([currentConnection, trackList, playlistList]) => {
        setConnection(currentConnection)
        setStatuses(
          new Map(trackList.map((status) => [status.trackId, status])),
        )
        setPlaylistStatuses(
          new Map(playlistList.map((status) => [status.playlistId, status])),
        )
      })
      .finally(() => setIsLoading(false))

    return () => {
      unsubscribeTracks()
      unsubscribePlaylists()
    }
  }, [])

  const getStatus = useCallback(
    (trackId: number) => statuses.get(trackId) ?? null,
    [statuses],
  )
  const getPlaylistStatus = useCallback(
    (playlistId: number) => playlistStatuses.get(playlistId) ?? null,
    [playlistStatuses],
  )

  // Retorna a mensagem de erro, ou null se conectou
  const connect = useCallback(async (params: CloudConnectParams) => {
    const result = await window.api.cloud.connect(params)
    if (!result.ok) {
      return result.error
    }
    setConnection(result.connection)
    return null
  }, [])

  const disconnect = useCallback(async () => {
    await window.api.cloud.disconnect()
    setConnection(null)
    setStatuses(new Map())
    setPlaylistStatuses(new Map())
  }, [])

  const enqueueTrack = useCallback(
    (trackId: number) => window.api.cloud.enqueueTrack(trackId),
    [],
  )
  const removeTrack = useCallback(
    (trackId: number) => window.api.cloud.removeTrack(trackId),
    [],
  )
  const syncPlaylist = useCallback(
    (playlistId: number) => window.api.cloud.syncPlaylist(playlistId),
    [],
  )
  const unsyncPlaylist = useCallback(
    (playlistId: number) => window.api.cloud.unsyncPlaylist(playlistId),
    [],
  )

  const value = useMemo(
    () => ({
      connection,
      isLoading,
      statuses,
      getStatus,
      playlistStatuses,
      getPlaylistStatus,
      connect,
      disconnect,
      enqueueTrack,
      removeTrack,
      syncPlaylist,
      unsyncPlaylist,
    }),
    [
      connection,
      isLoading,
      statuses,
      getStatus,
      playlistStatuses,
      getPlaylistStatus,
      connect,
      disconnect,
      enqueueTrack,
      removeTrack,
      syncPlaylist,
      unsyncPlaylist,
    ],
  )

  return <CloudContext.Provider value={value}>{children}</CloudContext.Provider>
}

export function useCloud() {
  const context = useContext(CloudContext)

  if (!context) {
    throw new Error('useCloud precisa estar dentro de <CloudProvider>')
  }

  return context
}
