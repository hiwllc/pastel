import { Hono } from 'hono'
import type { AppEnv } from '../env'
import { ApiFailure, notFound } from '../errors'
import { verifyLocalSignature } from '../storage'

// Só existe com STORAGE_MODE=local: faz o papel do endpoint S3 do R2 no
// `wrangler dev`, servindo/recebendo arquivos pelo binding MEDIA. Em produção
// essas rotas nem são montadas (ver app.ts).
export function devStorageRoutes(now: () => number) {
  const app = new Hono<AppEnv>()

  app.on(['GET', 'PUT'], '/dev-storage/*', async (c) => {
    const secret = c.env.LOCAL_SIGNING_SECRET
    const key = decodeURIComponent(
      new URL(c.req.url).pathname.slice('/dev-storage/'.length),
    )
    const method = c.req.method

    const valid =
      secret !== undefined &&
      c.req.query('method') === method &&
      (await verifyLocalSignature(
        secret,
        method,
        key,
        Number(c.req.query('expires')),
        c.req.query('signature') ?? '',
        now(),
      ))

    if (!valid) {
      throw new ApiFailure(
        401,
        'unauthorized',
        'Assinatura inválida ou expirada.',
      )
    }

    if (method === 'PUT') {
      await c.env.MEDIA.put(key, c.req.raw.body, {
        httpMetadata: { contentType: c.req.header('content-type') },
      })
      return c.body(null, 200)
    }

    // Range é o que deixa o <audio> fazer seek sem baixar o arquivo inteiro
    const rangeHeader = c.req.header('range')
    const object = await c.env.MEDIA.get(
      key,
      rangeHeader ? { range: c.req.raw.headers } : {},
    )

    if (!object) {
      throw notFound('Arquivo')
    }

    const headers = new Headers()
    object.writeHttpMetadata(headers)
    headers.set('accept-ranges', 'bytes')
    headers.set('etag', object.httpEtag)

    const range = object.range as
      | { offset?: number; length?: number }
      | undefined
    if (rangeHeader && range && range.offset !== undefined) {
      const length = range.length ?? object.size - range.offset
      headers.set(
        'content-range',
        `bytes ${range.offset}-${range.offset + length - 1}/${object.size}`,
      )
      headers.set('content-length', String(length))
      return new Response(object.body, { status: 206, headers })
    }

    headers.set('content-length', String(object.size))
    return new Response(object.body, { status: 200, headers })
  })

  return app
}
