import { createReadStream } from 'node:fs'
import { stat } from 'node:fs/promises'
import { Readable } from 'node:stream'
import { parseMediaUrl } from '../shared/player'
import { createWavStream, readAiffLayout, wavSize } from './aiff-wav'
import type { LibraryRepository } from './library-repository'

const MIME_TYPES_BY_EXTENSION: Record<string, string> = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.flac': 'audio/flac',
}
const AIFF_EXTENSIONS = new Set(['.aif', '.aiff'])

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
  // O fim pedido pode passar do arquivo
  const end = Math.min(match?.[2] ? Number(match[2]) : size - 1, size - 1)

  return { start, end }
}

// Node's Buffer/stream types don't structurally satisfy lib.dom's BodyInit
// under TS 5.7+, even though Response accepts them fine at runtime.
function toBodyInit(body: ReadableStream): BodyInit {
  return body as unknown as BodyInit
}

function serveStream(
  stream: Readable,
  { start, end }: { start: number; end: number },
  size: number,
  contentType: string,
  isPartial: boolean,
): Response {
  const headers: Record<string, string> = {
    'content-type': contentType,
    'content-length': String(end - start + 1),
    'accept-ranges': 'bytes',
  }

  if (isPartial) {
    headers['content-range'] = `bytes ${start}-${end}/${size}`
  }

  return new Response(toBodyInit(Readable.toWeb(stream) as ReadableStream), {
    status: isPartial ? 206 : 200,
    headers,
  })
}

type MediaProtocolDependencies = {
  repository: LibraryRepository
  statFile?: (path: string) => Promise<{ size: number }>
  createFileStream?: (
    path: string,
    range: { start: number; end: number },
  ) => Readable
}

export function createMediaProtocolHandler({
  repository,
  statFile = stat,
  createFileStream = (path, range) => createReadStream(path, range),
}: MediaProtocolDependencies) {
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
      try {
        const layout = await readAiffLayout(track.path)
        const size = wavSize(layout)
        const bytes = parseRange(range, size)

        return serveStream(
          createWavStream(track.path, layout, bytes),
          bytes,
          size,
          'audio/wav',
          range !== null,
        )
      } catch {
        return new Response(null, { status: 415 })
      }
    }

    const { size } = await statFile(track.path)
    const bytes = parseRange(range, size)

    return serveStream(
      createFileStream(track.path, bytes),
      bytes,
      size,
      mimeTypeForPath(track.path),
      range !== null,
    )
  }
}
