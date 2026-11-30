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
  // Faixas baixadas pra ouvir offline (o arquivo fica no Cache Storage)
  downloads: {
    key: string
    value: { trackId: string; bytes: number; downloadedAt: number }
  }
  // Playlists marcadas pra ficar no celular
  offlinePlaylists: {
    key: string
    value: { playlistId: string; enabledAt: number }
  }
}

export type LocalDb = IDBPDatabase<PastelDb>

const STORES = [
  'tracks',
  'playlists',
  'covers',
  'meta',
  'downloads',
  'offlinePlaylists',
] as const

export function openLocalDb(name = 'pastel'): Promise<LocalDb> {
  return openDB<PastelDb>(name, 2, {
    // Por versão: quem já tinha a 1 só ganha os stores novos
    upgrade(db, oldVersion) {
      if (oldVersion < 1) {
        db.createObjectStore('tracks', { keyPath: 'id' })
        db.createObjectStore('playlists', { keyPath: 'id' })
        db.createObjectStore('covers', { keyPath: 'trackId' })
        db.createObjectStore('meta')
      }
      if (oldVersion < 2) {
        db.createObjectStore('downloads', { keyPath: 'trackId' })
        db.createObjectStore('offlinePlaylists', { keyPath: 'playlistId' })
      }
    },
  })
}

// Ao sair (ou trocar de conta): nada do que está aqui vale mais
export async function clearLocalDb(db: LocalDb) {
  const tx = db.transaction(STORES, 'readwrite')
  await Promise.all([
    ...STORES.map((store) => tx.objectStore(store).clear()),
    tx.done,
  ])
}
