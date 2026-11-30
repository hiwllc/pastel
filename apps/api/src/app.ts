import { Hono } from 'hono'
import { cors } from 'hono/cors'
import { requireDevice } from './auth'
import type { AppEnv } from './env'
import { ApiFailure, toErrorBody } from './errors'
import { devStorageRoutes } from './routes/dev-storage'
import { deviceRoutes, publicDeviceRoutes } from './routes/devices'
import { playlistRoutes } from './routes/playlists'
import { trackRoutes } from './routes/tracks'
import { createLocalSigner, createR2Signer, type Signer } from './storage'

type AppOptions = {
  // Injetável pra testes determinísticos
  now?: () => number
}

export function createApp({ now = Date.now }: AppOptions = {}) {
  const app = new Hono<AppEnv>()

  const getSigner = (c: {
    env: AppEnv['Bindings']
    req: { url: string }
  }): Signer =>
    c.env.STORAGE_MODE === 'local'
      ? createLocalSigner(c.env, new URL(c.req.url).origin, now)
      : createR2Signer(c.env, now)

  const allowedOrigins = (env: AppEnv['Bindings']) =>
    env.ALLOWED_ORIGINS.split(',').map((origin) => origin.trim())

  app.use('/v1/*', async (c, next) =>
    cors({
      origin: allowedOrigins(c.env),
      allowHeaders: ['authorization', 'content-type'],
      allowMethods: ['GET', 'PUT', 'POST', 'DELETE', 'OPTIONS'],
      maxAge: 86400,
    })(c, next),
  )

  app.get('/health', (c) => c.json({ ok: true }))

  app.route('/v1', publicDeviceRoutes(now))

  const authenticated = new Hono<AppEnv>()
  authenticated.use('*', requireDevice(now))
  authenticated.route('/', deviceRoutes(now))
  authenticated.route('/', trackRoutes(now, getSigner))
  authenticated.route('/', playlistRoutes(now))
  app.route('/v1', authenticated)

  // Só monta as rotas de storage local quando o modo pede
  app.use('/dev-storage/*', async (c, next) => {
    if (c.env.STORAGE_MODE !== 'local') {
      return c.notFound()
    }
    await next()
  })
  // Imita a política de CORS do bucket R2 (README): o app do celular baixa o
  // áudio com fetch() pra ouvir offline, e isso é uma requisição de outra origem
  app.use('/dev-storage/*', async (c, next) =>
    cors({
      origin: allowedOrigins(c.env),
      allowMethods: ['GET', 'HEAD', 'PUT'],
      exposeHeaders: [
        'Content-Length',
        'Content-Range',
        'Accept-Ranges',
        'ETag',
      ],
      maxAge: 3600,
    })(c, next),
  )
  app.route('/', devStorageRoutes(now))

  app.notFound((c) =>
    c.json(toErrorBody('not_found', 'Rota não encontrada.'), 404),
  )

  app.onError((error, c) => {
    if (error instanceof ApiFailure) {
      return c.json(toErrorBody(error.code, error.message), error.status)
    }

    console.error(error)
    return c.json(toErrorBody('internal', 'Erro interno.'), 500)
  })

  return app
}
