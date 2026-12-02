import type {
  CloudConnection,
  CloudConnectParams,
  CloudConnectResult,
  CloudDevice,
  CloudPairingCodeResult,
} from '../../shared/cloud'
import type { ActivitySync } from './activity-sync'
import { type CloudApiClient, CloudApiError } from './api-client'
import type { CloudConfigStore } from './config-store'
import type { CloudSyncService } from './sync-service'

type Dependencies = {
  configStore: CloudConfigStore
  service: CloudSyncService
  activity?: ActivitySync
  createClient: (options: { apiUrl: string; token?: string }) => CloudApiClient
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

// Aceita "pastel-api.x.workers.dev" sem esquema; exige https fora do localhost
// (o token do dispositivo trafega no header)
export function normalizeApiUrl(raw: string): string {
  const trimmed = raw.trim()
  const withScheme = /^https?:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`

  let url: URL
  try {
    url = new URL(withScheme)
  } catch {
    throw new Error('URL da API inválida.')
  }

  if (url.protocol !== 'https:' && !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error('A URL da API precisa ser https.')
  }

  return `${url.origin}${url.pathname}`.replace(/\/+$/, '')
}

function describeConnectError(
  error: unknown,
  mode: CloudConnectParams['mode'],
): string {
  if (error instanceof CloudApiError) {
    if (error.status === 401) {
      return mode === 'bootstrap'
        ? 'Token de bootstrap incorreto.'
        : 'Código de pareamento inválido ou expirado.'
    }
    return error.message
  }
  return error instanceof Error ? error.message : 'Não foi possível conectar.'
}

export function createCloudIpcHandlers({
  configStore,
  service,
  activity,
  createClient,
}: Dependencies) {
  return {
    getConnection: async (): Promise<CloudConnection | null> => {
      const config = await configStore.load()
      return config
        ? {
            apiUrl: config.apiUrl,
            deviceId: config.deviceId,
            deviceName: config.deviceName,
          }
        : null
    },

    connect: async (
      params: CloudConnectParams,
    ): Promise<CloudConnectResult> => {
      try {
        const apiUrl = normalizeApiUrl(params.apiUrl)
        const deviceName = params.deviceName.trim() || 'Pastelplay'
        const client = createClient({ apiUrl })
        const result =
          params.mode === 'bootstrap'
            ? await client.bootstrap(params.bootstrapToken.trim(), deviceName)
            : await client.claimPairingCode(params.pairingCode, deviceName)

        const connection: CloudConnection = {
          apiUrl,
          deviceId: result.device.id,
          deviceName: result.device.name,
        }
        await configStore.save({ ...connection, token: result.token })
        void service.resume()
        void activity?.sync()
        return { ok: true, connection }
      } catch (error) {
        return { ok: false, error: describeConnectError(error, params.mode) }
      }
    },

    // Revoga o token na API (best-effort) e limpa o estado local de envio
    disconnect: async (): Promise<void> => {
      const config = await configStore.load()
      if (config) {
        await createClient({ apiUrl: config.apiUrl, token: config.token })
          .revokeDevice(config.deviceId)
          .catch(() => {})
      }
      await configStore.clear()
      service.reset()
      activity?.reset()
    },

    // Código pra conectar o celular (ou outro computador) na mesma conta
    createPairingCode: async (): Promise<CloudPairingCodeResult> => {
      const config = await configStore.load()
      if (!config) {
        return { ok: false, error: 'Conecte este computador à nuvem primeiro.' }
      }
      try {
        const result = await createClient({
          apiUrl: config.apiUrl,
          token: config.token,
        }).createPairingCode()
        return {
          ok: true,
          code: result.code,
          expiresAt: result.expiresAt,
          pairUrl: result.pairUrl,
        }
      } catch (error) {
        return {
          ok: false,
          error:
            error instanceof Error
              ? error.message
              : 'Não foi possível gerar o código.',
        }
      }
    },

    listDevices: async (): Promise<Array<CloudDevice>> => {
      const config = await configStore.load()
      if (!config) {
        return []
      }
      return createClient({
        apiUrl: config.apiUrl,
        token: config.token,
      }).listDevices()
    },

    // Desconecta OUTRO aparelho (o celular perdido, por exemplo). Este
    // computador sai pelo disconnect, que também limpa o estado local
    revokeDevice: async (deviceId: string): Promise<void> => {
      const config = await configStore.load()
      if (!config || deviceId === config.deviceId) {
        return
      }
      await createClient({
        apiUrl: config.apiUrl,
        token: config.token,
      }).revokeDevice(deviceId)
    },

    listStatuses: async () => service.listStatuses(),
    listPlaylistStatuses: async () => service.listPlaylistStatuses(),
    syncPlaylist: async (playlistId: number) =>
      service.syncPlaylist(playlistId),
    unsyncPlaylist: (playlistId: number) => service.unsyncPlaylist(playlistId),
    enqueueTrack: async (trackId: number) => service.enqueueTrack(trackId),
    removeTrack: (trackId: number) => service.removeTrack(trackId),
  }
}
