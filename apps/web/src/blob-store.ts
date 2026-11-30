// Onde ficam os arquivos baixados pra ouvir offline. No navegador é o Cache
// Storage (aguenta centenas de MB, diferente do localStorage); nos testes, um
// Map. A chave é o id da faixa (hash), não a URL assinada, que muda a cada vez

export type BlobKind = 'audio' | 'cover'

export type BlobStore = {
  put: (kind: BlobKind, id: string, blob: Blob) => Promise<void>
  get: (kind: BlobKind, id: string) => Promise<Blob | null>
  delete: (kind: BlobKind, id: string) => Promise<void>
  clear: () => Promise<void>
}

export const OFFLINE_CACHE = 'pastel-offline-v1'

// Caminho só usado como chave do cache, nunca buscado na rede
const keyOf = (kind: BlobKind, id: string) => `/__offline/${kind}/${id}`

export function createCacheBlobStore(cacheName = OFFLINE_CACHE): BlobStore {
  const open = () => caches.open(cacheName)
  return {
    put: async (kind, id, blob) => {
      const headers = new Headers({ 'content-length': String(blob.size) })
      if (blob.type) headers.set('content-type', blob.type)
      await (await open()).put(keyOf(kind, id), new Response(blob, { headers }))
    },
    get: async (kind, id) => {
      const response = await (await open()).match(keyOf(kind, id))
      return response ? response.blob() : null
    },
    delete: async (kind, id) => {
      await (await open()).delete(keyOf(kind, id))
    },
    clear: async () => {
      await caches.delete(cacheName)
    },
  }
}

export function createMemoryBlobStore(): BlobStore & { size: () => number } {
  const blobs = new Map<string, Blob>()
  return {
    put: async (kind, id, blob) => {
      blobs.set(keyOf(kind, id), blob)
    },
    get: async (kind, id) => blobs.get(keyOf(kind, id)) ?? null,
    delete: async (kind, id) => {
      blobs.delete(keyOf(kind, id))
    },
    clear: async () => {
      blobs.clear()
    },
    size: () => blobs.size,
  }
}
