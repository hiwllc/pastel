import { readdir, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { parseFile } from 'music-metadata'
import type { LibraryScanProgress, LibraryScanResult } from '../shared/library'
import { resolveGenre } from './genre'
import type { LibraryRepository, TrackUpsert } from './library-repository'

const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.aif', '.aiff'])
const DEFAULT_BATCH_SIZE = 20

type MetadataReader = (path: string) => Promise<{
  common: {
    title?: string
    artist?: string
    album?: string
    genre?: Array<string>
    picture?: Array<{
      data: Uint8Array
      format: string
    }>
  }
  format: {
    duration?: number
    container?: string
  }
}>

type ScannerDependencies = {
  repository: LibraryRepository
  readMetadata?: MetadataReader
  batchSize?: number
}

type LibraryScanOptions = {
  // Pula o arquivo antes de ler as tags (a parte cara)
  shouldSkip?: (
    path: string,
    file: { fileSize: number; modifiedAt: number },
  ) => boolean
  signal?: AbortSignal
}

export type LibraryScanner = (
  directory: string,
  onProgress?: (progress: LibraryScanProgress) => void,
  options?: LibraryScanOptions,
) => Promise<LibraryScanResult>

export function isSupportedAudioFile(path: string): boolean {
  return SUPPORTED_EXTENSIONS.has(extname(path).toLowerCase())
}

export function shouldIgnoreFileSystemEntry(name: string): boolean {
  return name.startsWith('.') || name.startsWith('_')
}

export async function findAudioFiles(
  directory: string,
): Promise<Array<string>> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      if (shouldIgnoreFileSystemEntry(entry.name)) {
        return []
      }

      const path = join(directory, entry.name)

      if (entry.isDirectory()) {
        return findAudioFiles(path)
      }

      return entry.isFile() && isSupportedAudioFile(path) ? [path] : []
    }),
  )

  return files.flat()
}

function chunk<T>(items: Array<T>, size: number): Array<Array<T>> {
  const chunks: Array<Array<T>> = []

  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size))
  }

  return chunks
}

type FileReadResult =
  | { ok: true; track: TrackUpsert | null }
  | { ok: false; path: string }

export function createLibraryScanner({
  repository,
  readMetadata = parseFile,
  batchSize = DEFAULT_BATCH_SIZE,
}: ScannerDependencies): LibraryScanner {
  return async (directory, onProgress, { shouldSkip, signal } = {}) => {
    const files = await findAudioFiles(directory)
    let indexed = 0
    let failed = 0
    let processed = 0
    const failedPaths: Array<string> = []

    for (const batch of chunk(files, batchSize)) {
      if (signal?.aborted) {
        break
      }

      const results = await Promise.all(
        batch.map(async (path): Promise<FileReadResult> => {
          try {
            const file = await stat(path)
            const fileSize = file.size
            const modifiedAt = Math.round(file.mtimeMs)

            if (shouldSkip?.(path, { fileSize, modifiedAt })) {
              return { ok: true, track: null }
            }

            const metadata = await readMetadata(path)
            const extension = extname(path).slice(1).toUpperCase()
            const cover = metadata.common.picture?.[0]
            const track: TrackUpsert = {
              path,
              title:
                metadata.common.title?.trim() || basename(path, extname(path)),
              artist: metadata.common.artist?.trim() || 'Artista desconhecido',
              album: metadata.common.album?.trim() || null,
              genre: resolveGenre(metadata.common.genre, path),
              coverData: cover ? Buffer.from(cover.data) : null,
              coverMimeType: cover?.format || null,
              duration: metadata.format.duration
                ? Math.round(metadata.format.duration * 1000)
                : null,
              format: metadata.format.container?.toUpperCase() || extension,
              fileSize,
              modifiedAt,
            }

            return { ok: true, track }
          } catch {
            return { ok: false, path }
          } finally {
            processed += 1
            onProgress?.({
              directory,
              discovered: files.length,
              processed,
              currentPath: path,
            })
          }
        }),
      )

      // Cancelado durante a leitura (reset): não grava o lote
      if (signal?.aborted) {
        break
      }

      for (const result of results) {
        if (result.ok) {
          if (result.track) {
            repository.upsert(result.track)
            indexed += 1
          }
        } else {
          failed += 1
          failedPaths.push(result.path)
        }
      }
    }

    return {
      directory,
      discovered: files.length,
      indexed,
      failed,
      failedPaths,
      cancelled: signal?.aborted ?? false,
    }
  }
}
