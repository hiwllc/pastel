import { describe, expect, it, vi } from 'vitest'
import { createCoverThumbnails } from './cover-thumbnail'

const original = Buffer.from([1, 2, 3, 4])
const small = Buffer.from([9])

function setup({
  saved,
  resized = small,
  cover = { coverData: original, coverMimeType: 'image/webp' },
}: {
  saved?: Buffer
  resized?: Buffer | null
  cover?: { coverData: Buffer | null; coverMimeType: string | null }
} = {}) {
  const repository = {
    findCoverById: vi.fn(() => cover),
    findThumbnailById: vi.fn(() => saved),
    saveThumbnail: vi.fn(),
  }
  const resize = vi.fn(() => resized)
  return {
    repository,
    resize,
    getThumbnail: createCoverThumbnails({ repository, resize }),
  }
}

describe('cover thumbnails', () => {
  it('creates and saves the thumbnail the first time', () => {
    const { repository, getThumbnail } = setup()

    expect(getThumbnail(1)).toEqual({ data: small, mimeType: 'image/jpeg' })
    expect(repository.saveThumbnail).toHaveBeenCalledWith(1, small)
  })

  it('reuses the saved one without reading the original', () => {
    const { repository, resize, getThumbnail } = setup({ saved: small })

    expect(getThumbnail(1)).toEqual({ data: small, mimeType: 'image/jpeg' })
    expect(repository.findCoverById).not.toHaveBeenCalled()
    expect(resize).not.toHaveBeenCalled()
  })

  it('falls back to the original when it cannot be resized', () => {
    const { repository, getThumbnail } = setup({ resized: null })

    expect(getThumbnail(1)).toEqual({ data: original, mimeType: 'image/webp' })
    expect(repository.saveThumbnail).not.toHaveBeenCalled()
  })

  it('returns null without a cover', () => {
    const { getThumbnail } = setup({
      cover: { coverData: null, coverMimeType: null },
    })

    expect(getThumbnail(1)).toBeNull()
  })
})
