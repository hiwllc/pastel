import { createReadStream } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { parseMediaUrl } from '../shared/player'
import { transcodeAiffToWav } from './aiff-transcoder'
import type { LibraryRepository } from './library-repository'

const MIME_TYPES_BY_EXTENSION: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
}
const AIFF_EXTENSIONS = new Set(['.aif', '.aiff'])
const MAX_CACHED_TRANSCODES = 3

function extensionOf(path: string): string {
  return path.slice(path.lastIndexOf('.')).toLowerCase()
}

function mimeTypeForPath(path: string): string {
  return (
    MIME_TYPES_BY_EXTENSION[extensionOf(path)] ?? 'application/octet-stream'
  )
}

function isAiffPath(path: string): boolean {
  return AIFF_EXTENSIONS.has(extensionOf(path))
}

function parseRange(
  range: string | null,
  size: number,
): { start: number; end: number } {
  if (!range) {
    return { start: 0, end: size - 1 }
  }

  const match = /bytes=(\d+)-(\d+)?/.exec(range)
  const start = match?.[1] ? Number(match[1]) : 0
  const end = match?.[2] ? Number(match[2]) : size - 1

  return { start, end }
}

// Node's Buffer/stream types don't structurally satisfy lib.dom's BodyInit
// under TS 5.7+, even though Response accepts them fine at runtime.
function toBodyInit(body: Buffer | ReadableStream): BodyInit {
  return body as unknown as BodyInit
}

function serveBuffer(
  buffer: Buffer,
  range: string | null,
  contentType: string,
): Response {
  const { start, end } = parseRange(range, buffer.length)
  const slice = buffer.subarray(start, end + 1)
  const headers: Record<string, string> = {
    'content-type': contentType,
    'content-length': String(slice.length),
    'accept-ranges': 'bytes',
  }

  if (range) {
    headers['content-range'] = `bytes ${start}-${end}/${buffer.length}`
  }

  return new Response(toBodyInit(slice), {
    status: range ? 206 : 200,
    headers,
  })
}

type MediaProtocolDependencies = {
  repository: LibraryRepository
  readAudioFile?: (path: string) => Promise<Buffer>
  transcodeAiff?: (buffer: Buffer) => Buffer
  statFile?: (path: string) => Promise<{ size: number }>
  createFileStream?: (
    path: string,
    range: { start: number; end: number },
  ) => Readable
}

export function createMediaProtocolHandler({
  repository,
  readAudioFile = (path: string) => readFile(path),
  transcodeAiff = transcodeAiffToWav,
  statFile = stat,
  createFileStream = (path, range) => createReadStream(path, range),
}: MediaProtocolDependencies) {
  const transcodeCache = new Map<number, Promise<Buffer>>()

  function getOrTranscode(id: number, path: string): Promise<Buffer> {
    const cached = transcodeCache.get(id)

    if (cached) {
      transcodeCache.delete(id)
      transcodeCache.set(id, cached)
      return cached
    }

    const promise = readAudioFile(path).then(transcodeAiff)
    transcodeCache.set(id, promise)

    if (transcodeCache.size > MAX_CACHED_TRANSCODES) {
      const oldestKey = transcodeCache.keys().next().value

      if (oldestKey !== undefined) {
        transcodeCache.delete(oldestKey)
      }
    }

    return promise
  }

  return async (request: Request): Promise<Response> => {
    const id = parseMediaUrl(request.url)

    if (id === null) {
      return new Response(null, { status: 404 })
    }

    const track = repository.findById(id)

    if (!track) {
      return new Response(null, { status: 404 })
    }

    const range = request.headers.get('range')

    if (isAiffPath(track.path)) {
      let buffer: Buffer

      try {
        buffer = await getOrTranscode(id, track.path)
      } catch {
        return new Response(null, { status: 415 })
      }

      return serveBuffer(buffer, range, 'audio/wav')
    }

    const stats = await statFile(track.path)
    const { start, end } = parseRange(range, stats.size)
    const stream = createFileStream(track.path, { start, end })
    const contentType = mimeTypeForPath(track.path)
    const headers: Record<string, string> = {
      'content-type': contentType,
      'content-length': String(end - start + 1),
      'accept-ranges': 'bytes',
    }

    if (range) {
      headers['content-range'] = `bytes ${start}-${end}/${stats.size}`
    }

    return new Response(toBodyInit(Readable.toWeb(stream) as ReadableStream), {
      status: range ? 206 : 200,
      headers,
    })
  }
}
