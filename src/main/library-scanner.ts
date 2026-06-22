import { readdir, stat } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { parseFile } from 'music-metadata'
import type { LibraryScanResult } from '../shared/library'
import type { LibraryRepository, TrackUpsert } from './library-repository'

const SUPPORTED_EXTENSIONS = new Set(['.mp3', '.wav', '.flac', '.aif', '.aiff'])

type MetadataReader = (path: string) => Promise<{
  common: {
    title?: string
    artist?: string
    album?: string
  }
  format: {
    duration?: number
    container?: string
  }
}>

type ScannerDependencies = {
  repository: LibraryRepository
  readMetadata?: MetadataReader
}

export function isSupportedAudioFile(path: string): boolean {
  return SUPPORTED_EXTENSIONS.has(extname(path).toLowerCase())
}

export async function findAudioFiles(
  directory: string,
): Promise<Array<string>> {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map(async (entry) => {
      const path = join(directory, entry.name)

      if (entry.isDirectory()) {
        return findAudioFiles(path)
      }

      return entry.isFile() && isSupportedAudioFile(path) ? [path] : []
    }),
  )

  return files.flat()
}

export function createLibraryScanner({
  repository,
  readMetadata = parseFile,
}: ScannerDependencies) {
  return async (directory: string): Promise<LibraryScanResult> => {
    const files = await findAudioFiles(directory)
    let indexed = 0
    let failed = 0

    for (const path of files) {
      try {
        const [metadata, file] = await Promise.all([
          readMetadata(path),
          stat(path),
        ])
        const extension = extname(path).slice(1).toUpperCase()
        const track: TrackUpsert = {
          path,
          title: metadata.common.title?.trim() || basename(path, extname(path)),
          artist: metadata.common.artist?.trim() || 'Artista desconhecido',
          album: metadata.common.album?.trim() || null,
          duration: metadata.format.duration
            ? Math.round(metadata.format.duration * 1000)
            : null,
          format: metadata.format.container?.toUpperCase() || extension,
          fileSize: file.size,
          modifiedAt: Math.round(file.mtimeMs),
        }

        repository.upsert(track)
        indexed += 1
      } catch {
        failed += 1
      }
    }

    return {
      directory,
      discovered: files.length,
      indexed,
      failed,
      cancelled: false,
    }
  }
}
