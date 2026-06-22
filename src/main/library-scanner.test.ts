import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LibraryRepository, TrackUpsert } from './library-repository'
import {
  createLibraryScanner,
  findAudioFiles,
  isSupportedAudioFile,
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

  it('finds supported files recursively', async () => {
    const directory = await createTemporaryDirectory()
    const nestedDirectory = join(directory, 'set')
    await mkdir(nestedDirectory)
    await Promise.all([
      writeFile(join(directory, 'first.mp3'), ''),
      writeFile(join(nestedDirectory, 'second.flac'), ''),
      writeFile(join(nestedDirectory, 'cover.jpg'), ''),
    ])

    await expect(findAudioFiles(directory)).resolves.toEqual(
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
      list: vi.fn(() => []),
      upsert: (track) => persisted.push(track),
    }
    const scan = createLibraryScanner({
      repository,
      readMetadata: vi.fn(async () => ({
        common: {
          artist: 'Pastel Artist',
          album: 'Pastel Album',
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
      duration: 123456,
      format: 'WAVE',
    })
  })
})
