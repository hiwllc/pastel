import { join } from 'node:path'
import {
  COVER_CONTENT_TYPES,
  MAX_COVER_BYTES,
  type UploadKind,
} from '@pastel/shared'
import type {
  CloudPlaylistStatus,
  CloudSyncStatus,
  CloudTrackStatus,
  CloudUploadStage,
} from '../../shared/cloud'
import { type CloudApiClient, CloudApiError } from './api-client'
import type { CloudRepository, PendingDeleteKind } from './cloud-repository'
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
  notifyPlaylist: (status: CloudPlaylistStatus) => void
  // A faixa chegou à nuvem: curtida/reprodução feita durante o envio já pode ir
  onTrackSynced?: () => void
  randomUUID: () => string
  now: () => number
}

export const TRACK_PIN = 'track'
const PLAYLIST_PIN_PREFIX = 'playlist:'
export const playlistPin = (playlistId: number) =>
  `${PLAYLIST_PIN_PREFIX}${playlistId}`

// Motivos (pins) de uma faixa no formato que o renderer mostra
export function describePins(reasons: Array<string>): {
  manual: boolean
  playlistIds: Array<number>
} {
  return {
    manual: reasons.includes(TRACK_PIN),
    playlistIds: reasons
      .filter((reason) => reason.startsWith(PLAYLIST_PIN_PREFIX))
      .map((reason) => Number(reason.slice(PLAYLIST_PIN_PREFIX.length)))
      .sort((a, b) => a - b),
  }
}

// Capturado ANTES de apagar a playlist/faixa localmente (o cascade apaga as
// linhas que a limpeza da nuvem precisa ler)
export type PlaylistSnapshot = { cloudId: string; trackIds: Array<number> }
export type TrackSnapshot = {
  trackId: number
  contentHash: string | null
  wasInCloud: boolean
  playlistIds: Array<number>
}

// Tarefas rápidas (só metadados), na frente das faixas: reordenar uma
// playlist não pode esperar 50 uploads. Apagar também passa pela fila pra
// nunca chegar à API antes de um envio da mesma playlist ainda em andamento,
// e fica gravado em cloud_pending_deletes até a API confirmar (sobrevive a
// ficar offline e a fechar o app)
type MetaJob =
  | { kind: 'playlist'; playlistId: number }
  | { kind: 'delete'; target: PendingDeleteKind; remoteId: string }

function describeError(error: unknown): string {
  if (error instanceof CloudApiError && error.status === 401) {
    return 'Este dispositivo foi desconectado da nuvem. Conecte de novo na tela Nuvem.'
  }
  if (error instanceof Error) {
    return error.message
  }
  return 'Erro desconhecido.'
}

const isNotFound = (error: unknown): boolean =>
  error instanceof CloudApiError && error.status === 404

// Fila de envio pra nuvem: uma tarefa por vez (a compressão é o passo
// pesado), persistida nas colunas cloud_status de tracks/playlists (sobrevive
// a fechar o app via resume()). Cada faixa só fica na nuvem enquanto tiver
// pelo menos um motivo (pin): envio manual ('track') ou playlist sincronizada.
export function createCloudSyncService(deps: Dependencies) {
  const metaQueue: Array<MetaJob> = []
  const trackQueue: Array<number> = []
  let draining: Promise<void> | null = null

  const buildPlaylistStatus = (playlistId: number): CloudPlaylistStatus => ({
    playlistId,
    ...deps.repository.getPlaylistStatus(playlistId),
    progress: deps.repository.getPlaylistProgress(playlistId),
  })

  const emitPlaylist = (
    playlistId: number,
    status: CloudSyncStatus | null,
    error: string | null = null,
  ) => {
    deps.repository.setPlaylistStatus(playlistId, status, error)
    deps.notifyPlaylist(buildPlaylistStatus(playlistId))
  }

  // Etapa da faixa sendo enviada agora (não persiste: só vale nesta sessão)
  const stages = new Map<number, CloudUploadStage>()

  const emit = (
    trackId: number,
    status: CloudSyncStatus | null,
    stage: CloudUploadStage | null = null,
    error: string | null = null,
  ) => {
    deps.repository.setStatus(trackId, status, error)
    if (stage) {
      stages.set(trackId, stage)
    } else {
      stages.delete(trackId)
    }
    deps.notify({
      trackId,
      status,
      stage,
      error,
      ...describePins(deps.repository.listPinReasons(trackId)),
    })

    // O progresso das playlists só muda quando a faixa troca de estado, não a
    // cada etapa do envio (preparando → comprimindo → enviando)
    if (stage === null || stage === 'preparing') {
      for (const playlistId of deps.repository.listSyncedPlaylistIdsWithTrack(
        trackId,
      )) {
        deps.notifyPlaylist(buildPlaylistStatus(playlistId))
      }
    }
  }

  // Um motivo entrou ou saiu sem a faixa mudar de estado (ex.: já estava na
  // nuvem e entrou numa playlist sincronizada): reenvia o status atual
  const emitReasons = (trackId: number) => {
    deps.notify({
      trackId,
      status: deps.repository.getStatus(trackId),
      stage: stages.get(trackId) ?? null,
      error: deps.repository.getError(trackId),
      ...describePins(deps.repository.listPinReasons(trackId)),
    })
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

  const ensureHash = async (track: {
    id: number
    path: string
    contentHash: string | null
  }) => {
    if (track.contentHash) {
      return track.contentHash
    }
    const hash = await deps.hashFile(track.path)
    deps.repository.setContentHash(track.id, hash)
    return hash
  }

  const processTrack = async (client: CloudApiClient, trackId: number) => {
    const track = deps.repository.getTrackForUpload(trackId)

    // Removida da biblioteca enquanto esperava na fila
    if (!track) {
      return
    }

    emit(trackId, 'uploading', 'preparing')
    const hash = await ensureHash(track)
    // Uma remoção antiga desta mesma faixa (que falhou offline) não pode
    // rodar depois e apagar o que está sendo enviado agora
    cancelDelete('track', hash)

    await client.putTrack(hash, {
      title: track.title,
      artist: track.artist,
      album: track.album,
      genre: track.genre,
      durationMs: track.duration,
      likedAt: track.likedAt,
      likedChangedAt: track.likedChangedAt,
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

    // Removida da nuvem (ou da biblioteca) durante o envio: desfaz
    if (deps.repository.countPins(trackId) === 0) {
      scheduleDelete('track', hash)
      emit(trackId, null)
      return
    }

    emit(trackId, 'synced')
    deps.onTrackSynced?.()
  }

  // Manda o "manifesto": nome + hashes das faixas na ordem. Pode citar faixas
  // ainda na fila; o celular mostra só as que já têm áudio.
  const processPlaylist = async (
    client: CloudApiClient,
    playlistId: number,
  ) => {
    const playlist = deps.repository.getPlaylistForSync(playlistId)

    // Apagada ou dessincronizada enquanto esperava
    if (!playlist?.cloudId) {
      return
    }

    emitPlaylist(playlistId, 'uploading')
    const trackIds: Array<string> = []
    for (const track of playlist.tracks) {
      let hash: string
      try {
        hash = await ensureHash(track)
      } catch {
        // Arquivo inacessível (disco desconectado): fica de fora do manifesto,
        // o celular não teria como tocar mesmo; entra no próximo envio
        continue
      }
      // Dois arquivos idênticos na playlist viram uma faixa só na nuvem
      if (!trackIds.includes(hash)) {
        trackIds.push(hash)
      }
    }

    await client.putPlaylist(playlist.cloudId, {
      name: playlist.name,
      trackIds,
    })

    // Dessincronizada durante o envio: o deletePlaylist já está na fila atrás
    if (deps.repository.getPlaylistCloudId(playlistId) === playlist.cloudId) {
      emitPlaylist(playlistId, 'synced')
    }
  }

  const processMeta = async (client: CloudApiClient, job: MetaJob) => {
    if (job.kind === 'playlist') {
      try {
        await processPlaylist(client, job.playlistId)
      } catch (error) {
        if (deps.repository.getPlaylistCloudId(job.playlistId)) {
          emitPlaylist(job.playlistId, 'error', describeError(error))
        }
      }
      return
    }

    // Remoção: sai da tabela quando a API confirma (404 = já não estava lá).
    // Qualquer outra falha (offline, servidor fora) fica gravada e é tentada
    // de novo no próximo resume (abrir o app ou conectar)
    try {
      if (job.target === 'playlist') {
        await client.deletePlaylist(job.remoteId)
      } else {
        await client.deleteTrack(job.remoteId)
      }
      deps.repository.removePendingDelete(job.target, job.remoteId)
    } catch (error) {
      if (isNotFound(error)) {
        deps.repository.removePendingDelete(job.target, job.remoteId)
      }
    }
  }

  const hasWork = () => metaQueue.length > 0 || trackQueue.length > 0

  const drain = (): Promise<void> => {
    if (draining) {
      return draining
    }

    const run = async () => {
      while (hasWork()) {
        const client = await deps.getClient()
        if (!client) {
          return
        }

        const meta = metaQueue.shift()
        if (meta) {
          await processMeta(client, meta)
          continue
        }

        const trackId = trackQueue.shift() as number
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

  // Se a fila está terminando agora, o loop pode já ter saído sem ver a
  // tarefa nova: tenta de novo quando ele acabar
  const kick = () => {
    if (draining) {
      void draining.then(() => {
        if (hasWork()) {
          void drain()
        }
      })
      return
    }
    void drain()
  }

  const scheduleTrack = (trackId: number) => {
    if (!trackQueue.includes(trackId)) {
      trackQueue.push(trackId)
    }
    kick()
  }

  // Uma tarefa por playlist na fila basta: ela lê o estado atual ao rodar.
  // Se a playlist está sendo enviada agora, ela já saiu da fila e entra de
  // novo (a mudança chegou depois da leitura)
  const schedulePlaylist = (playlistId: number) => {
    const queued = metaQueue.some(
      (job) => job.kind === 'playlist' && job.playlistId === playlistId,
    )
    if (!queued) {
      emitPlaylist(playlistId, 'queued')
      metaQueue.push({ kind: 'playlist', playlistId })
    }
    kick()
  }

  const isQueuedDelete = (target: PendingDeleteKind, remoteId: string) =>
    metaQueue.some(
      (job) =>
        job.kind === 'delete' &&
        job.target === target &&
        job.remoteId === remoteId,
    )

  // Grava antes de tentar: se o app fechar ou a rede cair, resume() refaz
  const scheduleDelete = (target: PendingDeleteKind, remoteId: string) => {
    deps.repository.addPendingDelete(target, remoteId, deps.now())
    if (!isQueuedDelete(target, remoteId)) {
      metaQueue.push({ kind: 'delete', target, remoteId })
    }
    kick()
  }

  const cancelDelete = (target: PendingDeleteKind, remoteId: string) => {
    deps.repository.removePendingDelete(target, remoteId)
    const index = metaQueue.findIndex(
      (job) =>
        job.kind === 'delete' &&
        job.target === target &&
        job.remoteId === remoteId,
    )
    if (index !== -1) {
      metaQueue.splice(index, 1)
    }
  }

  const enqueueTrack = (trackId: number, reason = TRACK_PIN) => {
    deps.repository.addPin(trackId, reason, deps.now())
    const status = deps.repository.getStatus(trackId)

    // Já na nuvem ou a caminho: o novo motivo basta
    if (
      status === 'synced' ||
      status === 'uploading' ||
      trackQueue.includes(trackId)
    ) {
      emitReasons(trackId)
      return
    }

    emit(trackId, 'queued')
    scheduleTrack(trackId)
  }

  const removeTrack = async (trackId: number, reason = TRACK_PIN) => {
    deps.repository.removePin(trackId, reason)

    if (deps.repository.countPins(trackId) > 0) {
      emitReasons(trackId)
      return
    }

    const queued = trackQueue.indexOf(trackId)
    if (queued !== -1) {
      trackQueue.splice(queued, 1)
      emit(trackId, null)
      return
    }

    const status = deps.repository.getStatus(trackId)

    // Enviando agora: processTrack desfaz ao terminar (checa os pins)
    if (status === 'uploading') {
      return
    }

    // Nunca chegou à nuvem (ou já tinha saído)
    if (status === null) {
      return
    }

    // Sai da interface na hora; a remoção na API vai pela fila gravada
    const track = deps.repository.getTrackForUpload(trackId)
    if (track?.contentHash) {
      scheduleDelete('track', track.contentHash)
    }
    emit(trackId, null)
  }

  return {
    enqueueTrack,
    removeTrack,

    // Liga a sincronização (ou reenvia, se já estava ligada)
    syncPlaylist: (playlistId: number) => {
      const playlist = deps.repository.getPlaylistForSync(playlistId)
      if (!playlist) {
        return
      }

      if (!playlist.cloudId) {
        deps.repository.setPlaylistCloudId(playlistId, deps.randomUUID())
      }

      // Manifesto primeiro: a playlist aparece no celular logo, e as faixas
      // vão ficando tocáveis conforme sobem
      schedulePlaylist(playlistId)
      for (const track of playlist.tracks) {
        enqueueTrack(track.id, playlistPin(playlistId))
      }
    },

    unsyncPlaylist: async (playlistId: number) => {
      const playlist = deps.repository.getPlaylistForSync(playlistId)
      if (!playlist?.cloudId) {
        return
      }

      deps.repository.setPlaylistCloudId(playlistId, null)
      deps.notifyPlaylist({
        playlistId,
        status: null,
        error: null,
        progress: { total: 0, synced: 0, failed: 0 },
      })
      scheduleDelete('playlist', playlist.cloudId)

      for (const track of playlist.tracks) {
        await removeTrack(track.id, playlistPin(playlistId))
      }
    },

    // ---------- ganchos das operações de playlist/biblioteca ----------

    onTrackAddedToPlaylist: (playlistId: number, trackId: number) => {
      if (!deps.repository.getPlaylistCloudId(playlistId)) {
        return
      }
      schedulePlaylist(playlistId)
      enqueueTrack(trackId, playlistPin(playlistId))
    },

    onTrackRemovedFromPlaylist: async (playlistId: number, trackId: number) => {
      if (!deps.repository.getPlaylistCloudId(playlistId)) {
        return
      }
      schedulePlaylist(playlistId)
      await removeTrack(trackId, playlistPin(playlistId))
    },

    // Renomeou ou reordenou
    onPlaylistChanged: (playlistId: number) => {
      if (deps.repository.getPlaylistCloudId(playlistId)) {
        schedulePlaylist(playlistId)
      }
    },

    snapshotPlaylist: (playlistId: number): PlaylistSnapshot | null => {
      const playlist = deps.repository.getPlaylistForSync(playlistId)
      return playlist?.cloudId
        ? {
            cloudId: playlist.cloudId,
            trackIds: playlist.tracks.map((track) => track.id),
          }
        : null
    },

    onPlaylistDeleted: async (
      playlistId: number,
      snapshot: PlaylistSnapshot,
    ) => {
      scheduleDelete('playlist', snapshot.cloudId)
      for (const trackId of snapshot.trackIds) {
        await removeTrack(trackId, playlistPin(playlistId))
      }
    },

    snapshotTrack: (trackId: number): TrackSnapshot => {
      const track = deps.repository.getTrackForUpload(trackId)
      return {
        trackId,
        contentHash: track?.contentHash ?? null,
        wasInCloud: deps.repository.getStatus(trackId) !== null,
        playlistIds: deps.repository.listSyncedPlaylistIdsWithTrack(trackId),
      }
    },

    // A faixa saiu da biblioteca: os pins foram junto (cascade), então sai
    // da nuvem também, e as playlists que a tinham reenviam o manifesto
    onTrackDeleted: (snapshot: TrackSnapshot) => {
      const queued = trackQueue.indexOf(snapshot.trackId)
      if (queued !== -1) {
        trackQueue.splice(queued, 1)
      } else if (snapshot.wasInCloud && snapshot.contentHash) {
        // Se estava enviando agora, processTrack desfaz sozinho (0 pins)
        scheduleDelete('track', snapshot.contentHash)
      }
      for (const playlistId of snapshot.playlistIds) {
        schedulePlaylist(playlistId)
      }
    },

    // Na abertura do app e ao conectar: retoma o que ficou pela metade
    resume: () => {
      for (const pending of deps.repository.listPendingDeletes()) {
        if (!isQueuedDelete(pending.kind, pending.remoteId)) {
          metaQueue.push({
            kind: 'delete',
            target: pending.kind,
            remoteId: pending.remoteId,
          })
        }
      }
      for (const playlistId of deps.repository.listPendingPlaylistIds()) {
        schedulePlaylist(playlistId)
      }
      for (const trackId of deps.repository.listPendingIds()) {
        emit(trackId, 'queued')
        if (!trackQueue.includes(trackId)) {
          trackQueue.push(trackId)
        }
      }
      return drain()
    },

    listStatuses: (): Array<CloudTrackStatus> => {
      const reasons = new Map<number, Array<string>>()
      for (const pin of deps.repository.listAllPins()) {
        reasons.set(pin.trackId, [
          ...(reasons.get(pin.trackId) ?? []),
          pin.reason,
        ])
      }
      return deps.repository.listStatuses().map((row) => ({
        ...row,
        stage: stages.get(row.trackId) ?? null,
        ...describePins(reasons.get(row.trackId) ?? []),
      }))
    },

    listPlaylistStatuses: (): Array<CloudPlaylistStatus> =>
      deps.repository.listSyncedPlaylistIds().map(buildPlaylistStatus),

    // Desconectar: nada do estado local vale mais (outra conta, outra API)
    reset: () => {
      metaQueue.length = 0
      trackQueue.length = 0
      deps.repository.clearCloudState()
    },

    // "Resetar aplicativo": chamado ANTES de apagar a biblioteca local (lê os
    // hashes e as playlists). Com removeFromCloud, agenda a remoção de tudo
    // que este computador enviou; sem, a nuvem fica como está (o celular
    // continua tocando, e reindexar a mesma pasta reconhece as faixas pelo
    // hash). Remoções já pendentes continuam valendo nos dois casos
    resetLibrary: ({ removeFromCloud }: { removeFromCloud: boolean }) => {
      trackQueue.length = 0
      const pendingDeletes = metaQueue.filter((job) => job.kind === 'delete')
      metaQueue.length = 0
      metaQueue.push(...pendingDeletes)

      if (removeFromCloud) {
        for (const cloudId of deps.repository.listPlaylistCloudIds()) {
          scheduleDelete('playlist', cloudId)
        }
        for (const hash of deps.repository.listUploadedTrackHashes()) {
          scheduleDelete('track', hash)
        }
      }

      deps.repository.clearCloudState({ keepPendingDeletes: true })
    },

    // Pros testes: espera a fila esvaziar
    whenIdle: async () => {
      while (draining) {
        await draining
      }
    },
  }
}

export type CloudSyncService = ReturnType<typeof createCloudSyncService>
