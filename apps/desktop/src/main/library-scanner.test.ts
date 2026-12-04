import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LibraryRepository, TrackUpsert } from './library-repository'
import {
  createLibraryScanner,
  findAudioFiles,
  isSupportedAudioFile,
  shouldIgnoreFileSystemEntry,
} from './library-scanner'

const temporaryDirectories: Array<string> = []

async function createTemporaryDirectory() {
  const directory = await mkdtemp(join(tmpdir(), 'pastelplay-'))
  temporaryDirectories.push(directory)
  return directory
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  )
})

describe('library scanner', () => {
  it('recognizes supported audio extensions case-insensitively', () => {
    expect(isSupportedAudioFile('/music/track.MP3')).toBe(true)
    expect(isSupportedAudioFile('/music/track.flac')).toBe(true)
    expect(isSupportedAudioFile('/music/cover.jpg')).toBe(false)
  })

  it('ignores files and directories starting with dot or underscore', () => {
    expect(shouldIgnoreFileSystemEntry('.hidden.mp3')).toBe(true)
    expect(shouldIgnoreFileSystemEntry('_temporary.wav')).toBe(true)
    expect(shouldIgnoreFileSystemEntry('track.flac')).toBe(false)
  })

  it('finds supported files recursively', async () => {
    const directory = await createTemporaryDirectory()
    const nestedDirectory = join(directory, 'set')
    const hiddenDirectory = join(directory, '.hidden')
    const temporaryDirectory = join(directory, '_temporary')
    await Promise.all([
      mkdir(nestedDirectory),
      mkdir(hiddenDirectory),
      mkdir(temporaryDirectory),
    ])
    await Promise.all([
      writeFile(join(directory, 'first.mp3'), ''),
      writeFile(join(directory, '.hidden.mp3'), ''),
      writeFile(join(directory, '_temporary.wav'), ''),
      writeFile(join(nestedDirectory, 'second.flac'), ''),
      writeFile(join(nestedDirectory, 'cover.jpg'), ''),
      writeFile(join(hiddenDirectory, 'third.mp3'), ''),
      writeFile(join(temporaryDirectory, 'fourth.aiff'), ''),
    ])

    const files = await findAudioFiles(directory)

    expect(files).toHaveLength(2)
    expect(files).toEqual(
      expect.arrayContaining([
        join(directory, 'first.mp3'),
        join(nestedDirectory, 'second.flac'),
      ]),
    )
  })

  it('extracts metadata and persists each track', async () => {
    const directory = await createTemporaryDirectory()
    const path = join(directory, 'fallback-name.wav')
    await writeFile(path, 'audio')
    const persisted: Array<TrackUpsert> = []
    const repository: LibraryRepository = {
      list: vi.fn(() => ({ tracks: [], total: 0 })),
      findById: vi.fn(() => undefined),
      findCoverById: vi.fn(() => undefined),
      findTrackById: vi.fn(() => undefined),
      upsert: (track) => persisted.push(track),
      deleteById: vi.fn(() => 0),
      toggleLiked: vi.fn(() => ({ likedAt: null })),
      recordPlay: vi.fn(),
      listRecentlyPlayed: vi.fn(() => []),
      listGenres: vi.fn(() => []),
      listFileStates: vi.fn(() => []),
      findThumbnailById: vi.fn(() => undefined),
      saveThumbnail: vi.fn(),
      listRecommendationCandidates: vi.fn(() => []),
      deleteAll: vi.fn(() => 0),
    }
    const scan = createLibraryScanner({
      repository,
      readMetadata: vi.fn(async () => ({
        common: {
          artist: 'Pastel Artist',
          album: 'Pastel Album',
          genre: ['Trance', 'Progressive'],
          picture: [
            {
              data: new Uint8Array([1, 2, 3]),
              format: 'image/jpeg',
            },
          ],
        },
        format: {
          duration: 123.456,
          container: 'WAVE',
        },
      })),
    })

    await expect(scan(directory)).resolves.toMatchObject({
      discovered: 1,
      indexed: 1,
      failed: 0,
    })
    expect(persisted).toHaveLength(1)
    expect(persisted[0]).toMatchObject({
      path,
      title: 'fallback-name',
      artist: 'Pastel Artist',
      album: 'Pastel Album',
      genre: 'Trance; Progressive',
      coverMimeType: 'image/jpeg',
      duration: 123456,
      format: 'WAVE',
    })
    expect(persisted[0]?.coverData).toEqual(Buffer.from([1, 2, 3]))
  })

  it('isolates per-file failures within a batch instead of rejecting the whole batch', async () => {
    const directory = await createTemporaryDirectory()
    const goodPath = join(directory, 'good.mp3')
    const badPath = join(directory, 'bad.mp3')
    await Promise.all([
      writeFile(goodPath, 'audio'),
      writeFile(badPath, 'audio'),
    ])
    const persisted: Array<TrackUpsert> = []
    const repository: LibraryRepository = {
      list: vi.fn(() => ({ tracks: [], total: 0 })),
      findById: vi.fn(() => undefined),
      findCoverById: vi.fn(() => undefined),
      findTrackById: vi.fn(() => undefined),
      upsert: (track) => persisted.push(track),
      deleteById: vi.fn(() => 0),
      toggleLiked: vi.fn(() => ({ likedAt: null })),
      recordPlay: vi.fn(),
      listRecentlyPlayed: vi.fn(() => []),
      listGenres: vi.fn(() => []),
      listFileStates: vi.fn(() => []),
      findThumbnailById: vi.fn(() => undefined),
      saveThumbnail: vi.fn(),
      listRecommendationCandidates: vi.fn(() => []),
      deleteAll: vi.fn(() => 0),
    }
    const scan = createLibraryScanner({
      repository,
      readMetadata: vi.fn(async (path: string) => {
        if (path === badPath) {
          throw new Error('corrupt tag')
        }

        return { common: {}, format: {} }
      }),
    })

    await expect(scan(directory)).resolves.toMatchObject({
      discovered: 2,
      indexed: 1,
      failed: 1,
      failedPaths: [badPath],
    })
    expect(persisted).toHaveLength(1)
    expect(persisted[0]?.path).toBe(goodPath)
  })

  it('reports progress once per file across multiple batches', async () => {
    const directory = await createTemporaryDirectory()
    const paths = await Promise.all(
      ['a.mp3', 'b.mp3', 'c.mp3'].map(async (name) => {
        const path = join(directory, name)
        await writeFile(path, 'audio')
        return path
      }),
    )
    const repository: LibraryRepository = {
      list: vi.fn(() => ({ tracks: [], total: 0 })),
      findById: vi.fn(() => undefined),
      findCoverById: vi.fn(() => undefined),
      findTrackById: vi.fn(() => undefined),
      upsert: vi.fn(),
      deleteById: vi.fn(() => 0),
      toggleLiked: vi.fn(() => ({ likedAt: null })),
      recordPlay: vi.fn(),
      listRecentlyPlayed: vi.fn(() => []),
      listGenres: vi.fn(() => []),
      listFileStates: vi.fn(() => []),
      findThumbnailById: vi.fn(() => undefined),
      saveThumbnail: vi.fn(),
      listRecommendationCandidates: vi.fn(() => []),
      deleteAll: vi.fn(() => 0),
    }
    const scan = createLibraryScanner({
      repository,
      readMetadata: vi.fn(async () => ({ common: {}, format: {} })),
      batchSize: 2,
    })
    const onProgress = vi.fn()

    await scan(directory, onProgress)

    expect(onProgress).toHaveBeenCalledTimes(3)
    const processedValues = onProgress.mock.calls.map(
      ([progress]) => progress.processed,
    )
    expect(new Set(processedValues)).toEqual(new Set([1, 2, 3]))
    const reportedPaths = onProgress.mock.calls.map(
      ([progress]) => progress.currentPath,
    )
    expect([...reportedPaths].sort()).toEqual([...paths].sort())
  })

  it('skips files before reading tags and stops when aborted', async () => {
    const directory = await createTemporaryDirectory()
    await Promise.all([
      writeFile(join(directory, 'known.mp3'), 'audio'),
      writeFile(join(directory, 'new.mp3'), 'audio'),
    ])
    const upsert = vi.fn()
    const repository = { upsert } as unknown as LibraryRepository
    const readMetadata = vi.fn(async () => ({ common: {}, format: {} }))
    const scan = createLibraryScanner({ repository, readMetadata })

    await expect(
      scan(directory, undefined, {
        shouldSkip: (path, file) =>
          path.endsWith('known.mp3') && file.fileSize === 5,
      }),
    ).resolves.toMatchObject({ discovered: 2, indexed: 1, failed: 0 })
    expect(readMetadata).toHaveBeenCalledExactlyOnceWith(
      join(directory, 'new.mp3'),
    )

    const controller = new AbortController()
    upsert.mockClear()
    readMetadata.mockImplementation(async () => {
      controller.abort()
      return { common: {}, format: {} }
    })

    await expect(
      scan(directory, undefined, { signal: controller.signal }),
    ).resolves.toMatchObject({ indexed: 0, cancelled: true })
    expect(upsert).not.toHaveBeenCalled()
  })
})
