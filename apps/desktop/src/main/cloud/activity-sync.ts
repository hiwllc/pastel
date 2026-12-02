import {
  type CloudTrack,
  MAX_ACTIVITIES_PER_REQUEST,
  type TrackActivity,
} from '@pastel/shared'
import type { LibraryActivityChange } from '../../shared/library'
import type { ActivityRepository, LocalActivity } from './activity-repository'
import type { CloudApiClient } from './api-client'

type Dependencies = {
  repository: ActivityRepository
  // null = desconectado
  getClient: () => Promise<Pick<
    CloudApiClient,
    'sendActivity' | 'listTracks'
  > | null>
  notify: (change: LibraryActivityChange) => void
}

// Mesma margem do celular (apps/web/src/sync.ts): o updated_at da API é de
// quando a requisição começou, não de quando foi salva
const PULL_OVERLAP_MS = 5 * 60_000
// O SQLite tem limite de parâmetros por consulta
const HASHES_PER_QUERY = 500

const likedTime = (row: {
  likedAt: number | null
  likedChangedAt: number | null
}) => row.likedChangedAt ?? row.likedAt ?? 0

function toActivity(row: LocalActivity): TrackActivity {
  const changedAt = likedTime(row)
  return {
    trackId: row.contentHash,
    ...(changedAt > 0 ? { liked: { likedAt: row.likedAt, changedAt } } : {}),
    ...(row.lastPlayedAt === null ? {} : { lastPlayedAt: row.lastPlayedAt }),
  }
}

// Curtidas e "tocadas recentemente" entre este computador e os outros
// aparelhos. Envia o que mudou aqui ANTES de buscar, e vale sempre a mudança
// mais recente. Falha (offline, API antiga) não perde nada: o que não foi
// confirmado continua marcado (activity_dirty) e vai na próxima
export function createActivitySync({
  repository,
  getClient,
  notify,
}: Dependencies) {
  let running: Promise<void> | null = null
  let again = false
  // Só em memória: ao abrir o app, confere a lista inteira uma vez
  let pulledAt: number | null = null
  // Muda ao desconectar, pra uma resposta da conta antiga não valer mais
  let generation = 0

  const push = async (
    client: Pick<CloudApiClient, 'sendActivity'>,
    current: number,
  ) => {
    while (current === generation) {
      const rows = repository.listDirty(MAX_ACTIVITIES_PER_REQUEST)
      if (rows.length === 0) {
        return
      }
      const activities = rows
        .map(toActivity)
        .filter((item) => item.liked || item.lastPlayedAt !== undefined)
      if (activities.length > 0) {
        await client.sendActivity({ activities })
      }
      repository.markClean(rows)
      // Lote incompleto = acabou. Sem isso, uma faixa que muda durante o envio
      // faria o laço rodar à toa (ela vai na próxima)
      if (rows.length < MAX_ACTIVITIES_PER_REQUEST) {
        return
      }
    }
  }

  const apply = (remoteTracks: Array<CloudTrack>) => {
    const likes: LibraryActivityChange['likes'] = []
    let playsChanged = false

    for (let at = 0; at < remoteTracks.length; at += HASHES_PER_QUERY) {
      const remotes = new Map(
        remoteTracks
          .slice(at, at + HASHES_PER_QUERY)
          .filter((track) => track.deletedAt === null)
          .map((track) => [track.id, track]),
      )
      for (const local of repository.findByHashes([...remotes.keys()])) {
        const remote = remotes.get(local.contentHash)
        if (!remote) {
          continue
        }
        // Sem likedChangedAt, a curtida da nuvem é só a que este computador
        // mandou no envio: não tem nada mais novo a dizer
        const changedAt = remote.likedChangedAt ?? 0
        const newerLike = changedAt > likedTime(local)
        const newerPlay = (remote.lastPlayedAt ?? 0) > (local.lastPlayedAt ?? 0)
        if (!newerLike && !newerPlay) {
          continue
        }
        repository.applyRemote(local.id, {
          ...(newerLike
            ? { likedAt: remote.likedAt, likedChangedAt: changedAt }
            : {}),
          ...(newerPlay ? { lastPlayedAt: remote.lastPlayedAt as number } : {}),
        })
        if (newerLike && remote.likedAt !== local.likedAt) {
          likes.push({ id: local.id, likedAt: remote.likedAt })
        }
        playsChanged = playsChanged || newerPlay
      }
    }

    if (likes.length > 0 || playsChanged) {
      notify({ likes, playsChanged })
    }
  }

  const run = async () => {
    const current = generation
    const client = await getClient()
    if (!client) {
      return
    }
    await push(client, current)
    const { tracks, serverTime } = await client.listTracks(
      pulledAt === null ? null : Math.max(0, pulledAt - PULL_OVERLAP_MS),
    )
    if (current !== generation) {
      return
    }
    apply(tracks)
    pulledAt = serverTime
  }

  // Uma por vez; pedir durante uma rodada faz outra em seguida
  const sync = (): Promise<void> => {
    if (running) {
      again = true
      return running
    }
    running = (async () => {
      do {
        again = false
        await run().catch(() => {})
      } while (again)
    })().finally(() => {
      running = null
    })
    return running
  }

  return {
    sync,
    // Desconectou: a próxima conexão pode ser outra conta
    reset: () => {
      generation += 1
      pulledAt = null
    },
  }
}

export type ActivitySync = ReturnType<typeof createActivitySync>
