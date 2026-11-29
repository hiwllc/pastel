import { join } from 'node:path'
import {
  COVER_CONTENT_TYPES,
  MAX_COVER_BYTES,
  type UploadKind,
} from '@pastel/shared'
import type {
  CloudSyncStatus,
  CloudTrackStatus,
  CloudUploadStage,
} from '../../shared/cloud'
import { type CloudApiClient, CloudApiError } from './api-client'
import type { CloudRepository } from './cloud-repository'
import type { Transcode } from './transcoder'

type Dependencies = {
  repository: CloudRepository
  // null = desconectado: a fila espera até conectar (resume)
  getClient: () => Promise<CloudApiClient | null>
  hashFile: (path: string) => Promise<string>
  transcode: Transcode
  tempDir: string
  readFile: (path: string) => Promise<Uint8Array>
  removeFile: (path: string) => Promise<void>
  notify: (status: CloudTrackStatus) => void
  now: () => number
}

export const TRACK_PIN = 'track'

function describeError(error: unknown): string {
  if (error instanceof CloudApiError && error.status === 401) {
    return 'Este dispositivo foi desconectado da nuvem. Conecte de novo na tela Nuvem.'
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Erro desconhecido.'
}

// Fila de envio pra nuvem: uma faixa por vez (a compressão é o passo pesado),
// persistida nas colunas cloud_status (sobrevive a fechar o app via resume()).
// Cada faixa só fica na nuvem enquanto tiver pelo menos um motivo (pin).
export function createCloudSyncService(deps: Dependencies) {
  const queue: Array<number> = []
  let draining: Promise<void> | null = null

  const emit = (
    trackId: number,
    status: CloudSyncStatus | null,
    stage: CloudUploadStage | null = null,
    error: string | null = null,
  ) => {
    deps.repository.setStatus(trackId, status, error)
    deps.notify({ trackId, status, stage, error })
  }

  const uploadObject = async (
    client: CloudApiClient,
    hash: string,
    kind: UploadKind,
    contentType: string,
    body: Uint8Array,
  ) => {
    const target = await client.requestUpload(hash, {
      kind,
      contentType,
      sizeBytes: body.byteLength,
    })
    await client.uploadToSignedUrl(target, body)
    await client.completeUpload(hash, { kind, key: target.key })
  }

  const processTrack = async (client: CloudApiClient, trackId: number) => {
    const track = deps.repository.getTrackForUpload(trackId)

    // Removida da biblioteca enquanto esperava na fila
    if (!track) {
      return
    }

    emit(trackId, 'uploading', 'preparing')
    const hash = track.contentHash ?? (await deps.hashFile(track.path))
    if (!track.contentHash) {
      deps.repository.setContentHash(trackId, hash)
    }

    await client.putTrack(hash, {
      title: track.title,
      artist: track.artist,
      album: track.album,
      genre: track.genre,
      durationMs: track.duration,
      likedAt: track.likedAt,
      lastPlayedAt: track.lastPlayedAt,
    })

    emit(trackId, 'uploading', 'compressing')
    const output = join(deps.tempDir, `${hash}.m4a`)
    try {
      await deps.transcode(track.path, output)
      const audio = await deps.readFile(output)
      emit(trackId, 'uploading', 'uploading')
      await uploadObject(client, hash, 'audio', 'audio/mp4', audio)
    } finally {
      await deps.removeFile(output).catch(() => {})
    }

    const cover = track.coverData
    const coverType = track.coverMimeType
    if (
      cover &&
      coverType &&
      (COVER_CONTENT_TYPES as ReadonlyArray<string>).includes(coverType) &&
      cover.byteLength <= MAX_COVER_BYTES
    ) {
      await uploadObject(
        client,
        hash,
        'cover',
        coverType,
        new Uint8Array(cover),
      )
    }

    // Removida da nuvem pelo usuário durante o envio: desfaz
    if (deps.repository.countPins(trackId) === 0) {
      await client.deleteTrack(hash).catch(() => {})
      emit(trackId, null)
      return
    }

    emit(trackId, 'synced')
  }

  const drain = (): Promise<void> => {
    if (draining) {
      return draining
    }

    const run = async () => {
      while (queue.length > 0) {
        const client = await deps.getClient()
        if (!client) {
          return
        }

        const trackId = queue.shift() as number
        try {
          await processTrack(client, trackId)
        } catch (error) {
          emit(trackId, 'error', null, describeError(error))
        }
      }
    }

    // O .finally roda depois da atribuição: com a fila vazia, run() termina
    // na hora, e um "draining = null" dentro dele seria sobrescrito pela
    // atribuição, deixando a fila presa numa promise já resolvida
    draining = run().finally(() => {
      draining = null
    })

    return draining
  }

  const schedule = (trackId: number) => {
    if (!queue.includes(trackId)) {
      queue.push(trackId)
    }

    // Se a fila está terminando agora, o loop pode já ter saído sem ver esta
    // faixa: tenta de novo quando ele acabar
    if (draining) {
      void draining.then(() => {
        if (queue.includes(trackId)) {
          void drain()
        }
      })
      return
    }
    void drain()
  }

  return {
    enqueueTrack: (trackId: number, reason = TRACK_PIN) => {
      deps.repository.addPin(trackId, reason, deps.now())
      const status = deps.repository.getStatus(trackId)

      // Já na nuvem ou a caminho: o novo motivo basta
      if (
        status === 'synced' ||
        status === 'uploading' ||
        queue.includes(trackId)
      ) {
        return
      }

      emit(trackId, 'queued')
      schedule(trackId)
    },

    removeTrack: async (trackId: number, reason = TRACK_PIN) => {
      deps.repository.removePin(trackId, reason)

      if (deps.repository.countPins(trackId) > 0) {
        return
      }

      const queued = queue.indexOf(trackId)
      if (queued !== -1) {
        queue.splice(queued, 1)
        emit(trackId, null)
        return
      }

      // Enviando agora: processTrack desfaz ao terminar (checa os pins)
      if (deps.repository.getStatus(trackId) === 'uploading') {
        return
      }

      const track = deps.repository.getTrackForUpload(trackId)
      const client = await deps.getClient()
      if (track?.contentHash && client) {
        try {
          await client.deleteTrack(track.contentHash)
        } catch (error) {
          // 404 = já não estava lá; qualquer outro erro mantém o estado
          if (!(error instanceof CloudApiError && error.status === 404)) {
            emit(trackId, 'error', null, describeError(error))
            return
          }
        }
      }
      emit(trackId, null)
    },

    // Na abertura do app e ao conectar: retoma o que ficou pela metade
    resume: () => {
      for (const trackId of deps.repository.listPendingIds()) {
        emit(trackId, 'queued')
        if (!queue.includes(trackId)) {
          queue.push(trackId)
        }
      }
      return drain()
    },

    listStatuses: (): Array<CloudTrackStatus> =>
      deps.repository.listStatuses().map((row) => ({ ...row, stage: null })),

    reset: () => {
      queue.length = 0
      deps.repository.clearCloudState()
    },

    // Pros testes: espera a fila esvaziar
    whenIdle: () => draining ?? Promise.resolve(),
  }
}

export type CloudSyncService = ReturnType<typeof createCloudSyncService>
