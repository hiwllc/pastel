import { parseCoverUrl } from '../shared/cover'
import type { LibraryRepository } from './library-repository'

// Node's Buffer type doesn't structurally satisfy lib.dom's BodyInit under
// TS 5.7+, even though Response accepts it fine at runtime.
function toBodyInit(body: Buffer): BodyInit {
  return body as unknown as BodyInit
}

type CoverProtocolDependencies = {
  repository: LibraryRepository
}

export function createCoverProtocolHandler({
  repository,
}: CoverProtocolDependencies) {
  return async (request: Request): Promise<Response> => {
    const id = parseCoverUrl(request.url)

    if (id === null) {
      return new Response(null, { status: 404 })
    }

    const cover = repository.findCoverById(id)

    if (!cover?.coverData || !cover.coverMimeType) {
      return new Response(null, { status: 404 })
    }

    return new Response(toBodyInit(cover.coverData), {
      status: 200,
      headers: {
        'content-type': cover.coverMimeType,
        'content-length': String(cover.coverData.length),
      },
    })
  }
}
