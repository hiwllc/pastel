import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import { flushActivity, withPending } from './activity'
import type { ApiClient } from './api'
import type { LocalDb } from './db'

type SyncApi = Pick<ApiClient, 'listTracks' | 'listPlaylists' | 'sendActivity'>

export type SyncResult = { tracks: number; playlists: number }

// Margem ao pedir "o que mudou desde a última vez". A API grava updated_at com
// o horário em que o envio do desktop começou, não quando ele foi salvo: se o
// celular sincronizar no meio desse envio, a marca passa por cima da mudança e
// ela nunca chegaria. Pedir com folga traz de novo algumas coisas já vistas,
// o que não faz mal (put sobrescreve, remoção repetida não acha nada)
export const SYNC_OVERLAP_MS = 5 * 60_000

const withOverlap = (since: number | undefined) =>
  since === undefined ? null : Math.max(0, since - SYNC_OVERLAP_MS)

// Aplica as mudanças desde o último sync. Primeira vez (sem marca): lista
// completa. Depois: só o que mudou, incluindo os avisos de remoção
// (deletedAt), que tiram o item da cópia local
export async function syncLibrary(
  api: SyncApi,
  db: LocalDb,
): Promise<SyncResult> {
  // Antes de buscar, pra lista já voltar com as curtidas daqui. Falhar não
  // impede o sync: continua pendente e vai na próxima
  await flushActivity(api, db).catch(() => {})

  const [tracksSince, playlistsSince] = await Promise.all([
    db.get('meta', 'tracksSince'),
    db.get('meta', 'playlistsSince'),
  ])

  const [trackChanges, playlistChanges] = await Promise.all([
    api.listTracks(withOverlap(tracksSince)),
    api.listPlaylists(withOverlap(playlistsSince)),
  ])

  const tx = db.transaction(
    ['tracks', 'playlists', 'meta', 'pendingActivity'],
    'readwrite',
  )
  const pending = new Map(
    (await tx.objectStore('pendingActivity').getAll()).map((item) => [
      item.trackId,
      item,
    ]),
  )
  const tracks = tx.objectStore('tracks')
  const playlists = tx.objectStore('playlists')
  const writes: Array<Promise<unknown>> = []

  for (const track of trackChanges.tracks) {
    writes.push(
      track.deletedAt === null
        ? tracks.put(withPending(track, pending.get(track.id)))
        : tracks.delete(track.id),
    )
  }
  for (const playlist of playlistChanges.playlists) {
    writes.push(
      playlist.deletedAt === null
        ? playlists.put(playlist)
        : playlists.delete(playlist.id),
    )
  }
  // A marca só avança junto com os dados (mesma transação): se o app fechar
  // no meio, o próximo sync pede tudo de novo desde a marca anterior
  writes.push(
    tx.objectStore('meta').put(trackChanges.serverTime, 'tracksSince'),
  )
  writes.push(
    tx.objectStore('meta').put(playlistChanges.serverTime, 'playlistsSince'),
  )
  await Promise.all([...writes, tx.done])

  return {
    tracks: trackChanges.tracks.length,
    playlists: playlistChanges.playlists.length,
  }
}

export type LocalLibrary = {
  // Só as que dá pra tocar (áudio já subiu), por título
  tracks: Array<CloudTrack>
  playlists: Array<CloudPlaylist>
}

export async function readLibrary(db: LocalDb): Promise<LocalLibrary> {
  const [tracks, playlists] = await Promise.all([
    db.getAll('tracks'),
    db.getAll('playlists'),
  ])
  return {
    tracks: tracks
      .filter((track) => track.hasAudio)
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR')),
    playlists: playlists.sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')),
  }
}

// Faixas tocáveis de uma playlist, na ordem dela. As que ainda estão subindo
// (sem áudio ou sem metadados ainda) ficam de fora e entram na contagem
export function resolvePlaylistTracks(
  playlist: CloudPlaylist,
  tracksById: Map<string, CloudTrack>,
): { tracks: Array<CloudTrack>; pending: number } {
  const tracks: Array<CloudTrack> = []
  for (const id of playlist.trackIds) {
    const track = tracksById.get(id)
    if (track?.hasAudio) {
      tracks.push(track)
    }
  }
  return { tracks, pending: playlist.trackIds.length - tracks.length }
}
