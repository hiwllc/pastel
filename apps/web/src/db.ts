import type { CloudPlaylist, CloudTrack } from '@pastel/shared'
import { type DBSchema, type IDBPDatabase, openDB } from 'idb'

// Cópia local da biblioteca da nuvem (IndexedDB): o app abre na hora, mesmo
// offline, e o sync busca só o que mudou (updatedSince)
type PastelDb = DBSchema & {
  tracks: { key: string; value: CloudTrack }
  playlists: { key: string; value: CloudPlaylist }
  // URLs assinadas das capas (valem 24 h): evita pedir de novo a cada tela
  covers: {
    key: string
    value: { trackId: string; url: string; expiresAt: number }
  }
  // serverTime do último sync de cada lista
  meta: { key: string; value: number }
}

export type LocalDb = IDBPDatabase<PastelDb>

export function openLocalDb(name = 'pastel'): Promise<LocalDb> {
  return openDB<PastelDb>(name, 1, {
    upgrade(db) {
      db.createObjectStore('tracks', { keyPath: 'id' })
      db.createObjectStore('playlists', { keyPath: 'id' })
      db.createObjectStore('covers', { keyPath: 'trackId' })
      db.createObjectStore('meta')
    },
  })
}

// Ao sair (ou trocar de conta): nada do que está aqui vale mais
export async function clearLocalDb(db: LocalDb) {
  const tx = db.transaction(
    ['tracks', 'playlists', 'covers', 'meta'],
    'readwrite',
  )
  await Promise.all([
    tx.objectStore('tracks').clear(),
    tx.objectStore('playlists').clear(),
    tx.objectStore('covers').clear(),
    tx.objectStore('meta').clear(),
    tx.done,
  ])
}
