import { createMiddleware } from 'hono/factory'
import { sha256Hex } from './crypto'
import { findActiveDeviceByTokenHash, touchDevice } from './db'
import type { AppEnv } from './env'
import { unauthorized } from './errors'

// Atualizar last_seen_at a cada requisição gastaria escrita no D1 à toa
const TOUCH_INTERVAL_MS = 60 * 60 * 1000

export function readBearerToken(header: string | undefined): string | null {
  const match = header?.match(/^Bearer\s+(.+)$/i)
  return match ? match[1].trim() : null
}

export function requireDevice(now: () => number) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const token = readBearerToken(c.req.header('authorization'))

    if (!token) {
      throw unauthorized()
    }

    const device = await findActiveDeviceByTokenHash(
      c.env.DB,
      await sha256Hex(token),
    )

    if (!device) {
      throw unauthorized()
    }

    const timestamp = now()
    if (
      device.lastSeenAt === null ||
      timestamp - device.lastSeenAt > TOUCH_INTERVAL_MS
    ) {
      await touchDevice(c.env.DB, device.userId, device.deviceId, timestamp)
    }

    c.set('userId', device.userId)
    c.set('deviceId', device.deviceId)
    await next()
  })
}
