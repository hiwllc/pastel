import type {
  DeviceListResponse,
  DeviceTokenResponse,
  PairingCodeResponse,
} from '@pastel/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import { readBearerToken } from '../auth'
import {
  generatePairingCode,
  generateToken,
  normalizePairingCode,
  safeEqual,
  sha256Hex,
} from '../crypto'
import {
  getOrCreateOwnerUser,
  insertDevice,
  insertPairingCode,
  listDevices,
  revokeDevice,
  takePairingCode,
} from '../db'
import type { AppEnv } from '../env'
import { ApiFailure, notFound, unauthorized } from '../errors'
import { parseJson } from '../validation'

const PAIRING_CODE_TTL_MS = 10 * 60 * 1000

const deviceNameSchema = z.string().trim().min(1).max(80)

async function createDeviceToken(
  db: D1Database,
  userId: string,
  name: string,
  now: number,
): Promise<DeviceTokenResponse> {
  const token = generateToken()
  const device = await insertDevice(db, {
    userId,
    name,
    tokenHash: await sha256Hex(token),
    now,
  })
  return { device, token }
}

// Rotas sem autenticação de dispositivo (têm a própria checagem)
export function publicDeviceRoutes(now: () => number) {
  const app = new Hono<AppEnv>()

  // Cria o primeiro dispositivo do dono, protegido pelo BOOTSTRAP_TOKEN
  // (secret do Worker). Os próximos dispositivos entram por pareamento.
  app.post('/auth/bootstrap', async (c) => {
    const expected = c.env.BOOTSTRAP_TOKEN
    const provided = readBearerToken(c.req.header('authorization'))

    if (!expected || !provided || !(await safeEqual(provided, expected))) {
      throw unauthorized()
    }

    const { deviceName } = await parseJson(
      c,
      z.object({ deviceName: deviceNameSchema }),
    )
    const timestamp = now()
    const userId = await getOrCreateOwnerUser(c.env.DB, timestamp)

    return c.json(
      await createDeviceToken(c.env.DB, userId, deviceName, timestamp),
      201,
    )
  })

  // Um dispositivo novo troca o código (mostrado num dispositivo já pareado,
  // ex.: QR code no desktop) por um token próprio
  app.post('/pairing-codes/claim', async (c) => {
    const { code, deviceName } = await parseJson(
      c,
      z.object({
        code: z.string().min(1).max(32),
        deviceName: deviceNameSchema,
      }),
    )
    const timestamp = now()
    const userId = await takePairingCode(
      c.env.DB,
      await sha256Hex(normalizePairingCode(code)),
      timestamp,
    )

    if (!userId) {
      throw new ApiFailure(401, 'unauthorized', 'Código inválido ou expirado.')
    }

    return c.json(
      await createDeviceToken(c.env.DB, userId, deviceName, timestamp),
      201,
    )
  })

  return app
}

export function deviceRoutes(now: () => number) {
  const app = new Hono<AppEnv>()

  app.get('/devices', async (c) => {
    const body: DeviceListResponse = {
      devices: await listDevices(c.env.DB, c.get('userId'), c.get('deviceId')),
    }
    return c.json(body)
  })

  app.delete('/devices/:id', async (c) => {
    const revoked = await revokeDevice(
      c.env.DB,
      c.get('userId'),
      c.req.param('id'),
      now(),
    )

    if (!revoked) {
      throw notFound('Dispositivo')
    }

    return c.body(null, 204)
  })

  app.post('/pairing-codes', async (c) => {
    const code = generatePairingCode()
    const expiresAt = now() + PAIRING_CODE_TTL_MS

    await insertPairingCode(c.env.DB, {
      codeHash: await sha256Hex(code),
      userId: c.get('userId'),
      deviceId: c.get('deviceId'),
      expiresAt,
    })

    // Link do QR: abre o app do celular já com o código e a API certa
    const webAppUrl = c.env.WEB_APP_URL?.trim().replace(/\/+$/, '')
    const apiOrigin = new URL(c.req.url).origin
    const pairUrl = webAppUrl
      ? `${webAppUrl}/pair?${new URLSearchParams({ api: apiOrigin, code })}`
      : null

    const body: PairingCodeResponse = { code, expiresAt, pairUrl }
    return c.json(body, 201)
  })

  return app
}
