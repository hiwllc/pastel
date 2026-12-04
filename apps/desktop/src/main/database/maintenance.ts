import {
  constants,
  copyFileSync,
  existsSync,
  rmSync,
  statfsSync,
  statSync,
  utimesSync,
} from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import { hasCoversInTracks, moveCoversOutOfTracks } from './cover-migration'

const BACKUP_MAX_AGE_MS = 14 * 24 * 60 * 60_000
const MIN_FREE_BYTES_TO_COMPACT = 50 * 1024 * 1024

const backupPathOf = (path: string) => `${path}.antes-das-capas`

// O SQLite não devolve ao disco o espaço do que foi apagado (reset, migração).
// Compactar reescreve o arquivo inteiro, então só quando sobra muito espaço
// vazio, e só se cabem o arquivo temporário e o WAL
function shouldCompact(database: Database.Database, path: string): boolean {
  const pragma = (name: string) =>
    Number(database.pragma(name, { simple: true }))
  const pageSize = pragma('page_size')
  const pages = pragma('page_count')
  const freePages = pragma('freelist_count')

  if (
    freePages * pageSize < MIN_FREE_BYTES_TO_COMPACT ||
    freePages < pages / 4
  ) {
    return false
  }

  const disk = statfsSync(dirname(path))

  return disk.bavail * disk.bsize > 2 * (pages - freePages) * pageSize
}

function needsCoverMigration(path: string): boolean {
  const database = new Database(path)

  try {
    return hasCoversInTracks(database)
  } finally {
    database.close()
  }
}

export function needsMaintenance(path: string): boolean {
  if (!existsSync(path)) {
    return false
  }

  const database = new Database(path)

  try {
    return hasCoversInTracks(database) || shouldCompact(database, path)
  } finally {
    database.close()
  }
}

// A migração já é tudo ou nada; a cópia cobre um erro de lógica nela. No macOS
// (APFS) é um clone, que não ocupa o dobro do espaço de início.
// Só com o banco FECHADO neste processo: no macOS e no Linux, abrir e fechar o
// arquivo por fora solta as travas do SQLite, e outro processo que abra o banco
// durante a migração o corrompe (aconteceu no teste do app empacotado)
function backUp(path: string) {
  const backupPath = backupPathOf(path)

  try {
    const database = new Database(path)
    try {
      database.pragma('wal_checkpoint(TRUNCATE)')
    } finally {
      database.close()
    }
    copyFileSync(path, backupPath, constants.COPYFILE_FICLONE)
    const now = new Date()
    utimesSync(backupPath, now, now)
  } catch (error) {
    rmSync(backupPath, { force: true })
    console.warn('Não foi possível copiar o banco antes da migração:', error)
  }
}

// Leva dezenas de segundos numa biblioteca com muitas capas: roda sempre em
// outro processo (maintenance-worker.ts)
export function runMaintenance(path: string) {
  if (needsCoverMigration(path)) {
    backUp(path)
  }

  const database = new Database(path)

  try {
    database.pragma('journal_mode = WAL')
    database.pragma('foreign_keys = ON')

    if (hasCoversInTracks(database)) {
      moveCoversOutOfTracks(database)
    }

    if (shouldCompact(database, path)) {
      try {
        database.exec('VACUUM')
      } catch (error) {
        // O app funciona igual, só com o arquivo maior
        console.warn('Não foi possível compactar o banco:', error)
      }
    }
  } finally {
    database.close()
  }
}

export function removeOldBackup(path: string) {
  const backupPath = backupPathOf(path)
  const backup = statSync(backupPath, { throwIfNoEntry: false })

  if (backup && Date.now() - backup.mtimeMs > BACKUP_MAX_AGE_MS) {
    rmSync(backupPath, { force: true })
  }
}
