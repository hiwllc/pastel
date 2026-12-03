import { isCoverThumbnailUrl, parseCoverUrl } from '../shared/cover'
import type { Cover } from './cover-thumbnail'
import type { LibraryRepository } from './library-repository'

// Node's Buffer type doesn't structurally satisfy lib.dom's BodyInit under
// TS 5.7+, even though Response accepts it fine at runtime.
function toBodyInit(body: Buffer): BodyInit {
  return body as unknown as BodyInit
}

type CoverProtocolDependencies = {
  repository: LibraryRepository
  getThumbnail: (id: number) => Cover | null
}

export function createCoverProtocolHandler({
  repository,
  getThumbnail,
}: CoverProtocolDependencies) {
  const findOriginal = (id: number): Cover | null => {
    const cover = repository.findCoverById(id)

    return cover?.coverData && cover.coverMimeType
      ? { data: cover.coverData, mimeType: cover.coverMimeType }
      : null
  }

  return async (request: Request): Promise<Response> => {
    const id = parseCoverUrl(request.url)

    if (id === null) {
      return new Response(null, { status: 404 })
    }

    const cover = isCoverThumbnailUrl(request.url)
      ? getThumbnail(id)
      : findOriginal(id)

    if (!cover) {
      return new Response(null, { status: 404 })
    }

    return new Response(toBodyInit(cover.data), {
      status: 200,
      headers: {
        'content-type': cover.mimeType,
        'content-length': String(cover.data.length),
      },
    })
  }
}
