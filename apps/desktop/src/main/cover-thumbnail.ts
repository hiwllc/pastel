import type { LibraryRepository } from './library-repository'

export type Cover = { data: Buffer; mimeType: string }

type CoverThumbnailDependencies = {
  repository: Pick<
    LibraryRepository,
    'findCoverById' | 'findThumbnailById' | 'saveThumbnail'
  >
  // JPEG pequeno, ou null se o formato não puder ser lido
  resize: (cover: Buffer) => Buffer | null
}

// Miniatura criada na primeira vez que aparece e guardada no banco: gerar todas
// de uma vez atrasaria a abertura. Sem conseguir reduzir, devolve a original
export function createCoverThumbnails({
  repository,
  resize,
}: CoverThumbnailDependencies) {
  return (id: number): Cover | null => {
    const saved = repository.findThumbnailById(id)

    if (saved) {
      return { data: saved, mimeType: 'image/jpeg' }
    }

    const cover = repository.findCoverById(id)

    if (!cover?.coverData || !cover.coverMimeType) {
      return null
    }

    const thumbnail = resize(cover.coverData)

    if (!thumbnail) {
      return { data: cover.coverData, mimeType: cover.coverMimeType }
    }

    repository.saveThumbnail(id, thumbnail)

    return { data: thumbnail, mimeType: 'image/jpeg' }
  }
}
