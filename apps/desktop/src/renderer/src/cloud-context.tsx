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
  CloudTrackStatus,
} from '../../shared/cloud'

type CloudContextValue = {
  connection: CloudConnection | null
  isLoading: boolean
  statuses: Map<number, CloudTrackStatus>
  getStatus: (trackId: number) => CloudTrackStatus | null
  connect: (params: CloudConnectParams) => Promise<string | null>
  disconnect: () => Promise<void>
  enqueueTrack: (trackId: number) => Promise<void>
  removeTrack: (trackId: number) => Promise<void>
}

const CloudContext = createContext<CloudContextValue | null>(null)

// Conexão com a nuvem + status de envio por faixa. Instanciado uma vez em
// Layout; os status chegam do main via push (cloud:statusChanged)
export function CloudProvider({ children }: { children: ReactNode }) {
  const [connection, setConnection] = useState<CloudConnection | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [statuses, setStatuses] = useState<Map<number, CloudTrackStatus>>(
    () => new Map(),
  )

  useEffect(() => {
    const unsubscribe = window.api.cloud.onStatusChanged((status) => {
      setStatuses((current) => {
        const next = new Map(current)
        if (status.status === null) {
          next.delete(status.trackId)
        } else {
          next.set(status.trackId, status)
        }
        return next
      })
    })

    void Promise.all([
      window.api.cloud.getConnection(),
      window.api.cloud.listStatuses(),
    ])
      .then(([currentConnection, list]) => {
        setConnection(currentConnection)
        setStatuses(new Map(list.map((status) => [status.trackId, status])))
      })
      .finally(() => setIsLoading(false))

    return unsubscribe
  }, [])

  const getStatus = useCallback(
    (trackId: number) => statuses.get(trackId) ?? null,
    [statuses],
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
  }, [])

  const enqueueTrack = useCallback(
    (trackId: number) => window.api.cloud.enqueueTrack(trackId),
    [],
  )
  const removeTrack = useCallback(
    (trackId: number) => window.api.cloud.removeTrack(trackId),
    [],
  )

  const value = useMemo(
    () => ({
      connection,
      isLoading,
      statuses,
      getStatus,
      connect,
      disconnect,
      enqueueTrack,
      removeTrack,
    }),
    [
      connection,
      isLoading,
      statuses,
      getStatus,
      connect,
      disconnect,
      enqueueTrack,
      removeTrack,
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
