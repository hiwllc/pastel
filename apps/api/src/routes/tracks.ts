import {
  AUDIO_CONTENT_TYPES,
  COVER_CONTENT_TYPES,
  MAX_ACTIVITIES_PER_REQUEST,
  MAX_AUDIO_BYTES,
  MAX_COVER_BYTES,
  type SignedUrl,
  type TrackListResponse,
} from '@pastel/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  applyActivities,
  getTrackRow,
  listTracks,
  setTrackObject,
  softDeleteTrack,
  toCloudTrack,
  upsertTrack,
} from '../db'
import type { AppEnv } from '../env'
import { ApiFailure, invalidRequest, notFound } from '../errors'
import { objectKey, type Signer } from '../storage'
import { parseJson } from '../validation'

// Upload: o suficiente pra enviar um arquivo grande numa conexão lenta
const UPLOAD_URL_TTL_SECONDS = 30 * 60
// Streaming: precisa durar a faixa inteira, incluindo pausas e seeks
const STREAM_URL_TTL_SECONDS = 6 * 60 * 60
const COVER_URL_TTL_SECONDS = 24 * 60 * 60

const TRACK_ID_PATTERN = '[0-9a-f]{64}'

const nullableText = z.string().trim().max(500).nullable().optional()
const nullableTimestamp = z.number().int().nonnegative().nullable().optional()

const metadataSchema = z.object({
  title: z.string().trim().min(1).max(500),
  artist: z.string().trim().min(1).max(500),
  album: nullableText,
  genre: nullableText,
  durationMs: z.number().int().nonnegative().nullable().optional(),
  likedAt: nullableTimestamp,
  likedChangedAt: nullableTimestamp,
  lastPlayedAt: nullableTimestamp,
})

const timestamp = z.number().int().nonnegative()

const activitySchema = z.object({
  activities: z
    .array(
      z.object({
        trackId: z.string().regex(new RegExp(`^${TRACK_ID_PATTERN}$`)),
        liked: z
          .object({ likedAt: timestamp.nullable(), changedAt: timestamp })
          .optional(),
        lastPlayedAt: timestamp.optional(),
      }),
    )
    .max(MAX_ACTIVITIES_PER_REQUEST),
})

const uploadRequestSchema = z.object({
  kind: z.enum(['audio', 'cover']),
  contentType: z.string(),
  sizeBytes: z.number().int().positive(),
})

const LIMITS = {
  audio: {
    types: AUDIO_CONTENT_TYPES as ReadonlyArray<string>,
    maxBytes: MAX_AUDIO_BYTES,
  },
  cover: {
    types: COVER_CONTENT_TYPES as ReadonlyArray<string>,
    maxBytes: MAX_COVER_BYTES,
  },
}

export function trackRoutes(
  now: () => number,
  getSigner: (c: { env: AppEnv['Bindings']; req: { url: string } }) => Signer,
) {
  const app = new Hono<AppEnv>()

  app.get('/tracks', async (c) => {
    const since = c.req.query('updatedSince')
    const updatedSince = since === undefined ? null : Number(since)

    if (updatedSince !== null && !Number.isFinite(updatedSince)) {
      throw invalidRequest(
        'updatedSince precisa ser um timestamp em milissegundos.',
      )
    }

    // Pega o horário ANTES da query: o que mudar durante ela entra no próximo sync
    const serverTime = now()
    const body: TrackListResponse = {
      tracks: await listTracks(c.env.DB, c.get('userId'), updatedSince),
      serverTime,
    }
    return c.json(body)
  })

  // Curtidas e reproduções de qualquer aparelho, em lote (o celular junta as
  // que fez offline)
  app.post('/activity', async (c) => {
    const { activities } = await parseJson(c, activitySchema)
    await applyActivities(c.env.DB, c.get('userId'), activities, now())
    return c.body(null, 204)
  })

  app.get(`/tracks/:id{${TRACK_ID_PATTERN}}`, async (c) => {
    const row = await getTrackRow(c.env.DB, c.get('userId'), c.req.param('id'))

    if (!row || row.deleted_at !== null) {
      throw notFound('Faixa')
    }

    return c.json(toCloudTrack(row))
  })

  app.put(`/tracks/:id{${TRACK_ID_PATTERN}}`, async (c) => {
    const input = await parseJson(c, metadataSchema)
    const track = await upsertTrack(
      c.env.DB,
      c.get('userId'),
      c.req.param('id'),
      input,
      now(),
    )
    return c.json(track)
  })

  app.delete(`/tracks/:id{${TRACK_ID_PATTERN}}`, async (c) => {
    const userId = c.get('userId')
    const trackId = c.req.param('id')
    const row = await getTrackRow(c.env.DB, userId, trackId)

    if (!row || row.deleted_at !== null) {
      throw notFound('Faixa')
    }

    const keys = [row.audio_key, row.cover_key].filter(
      (key): key is string => key !== null,
    )
    if (keys.length > 0) {
      await c.env.MEDIA.delete(keys)
    }
    await softDeleteTrack(c.env.DB, userId, trackId, now())

    return c.body(null, 204)
  })

  // Passo 1 do upload: a faixa precisa existir (PUT /tracks/:id antes)
  app.post(`/tracks/:id{${TRACK_ID_PATTERN}}/uploads`, async (c) => {
    const { kind, contentType, sizeBytes } = await parseJson(
      c,
      uploadRequestSchema,
    )
    const limit = LIMITS[kind]

    if (!limit.types.includes(contentType)) {
      throw new ApiFailure(
        415,
        'unsupported_media_type',
        `Tipo não aceito pra ${kind}: ${contentType}. Aceitos: ${limit.types.join(', ')}.`,
      )
    }

    if (sizeBytes > limit.maxBytes) {
      throw new ApiFailure(
        413,
        'too_large',
        `Arquivo maior que ${limit.maxBytes} bytes.`,
      )
    }

    const userId = c.get('userId')
    const trackId = c.req.param('id')
    const row = await getTrackRow(c.env.DB, userId, trackId)

    if (!row || row.deleted_at !== null) {
      throw notFound('Faixa')
    }

    const key = objectKey(userId, trackId, kind, contentType)
    const body: SignedUrl & { key: string } = {
      ...(await getSigner(c).signPut(key, contentType, UPLOAD_URL_TTL_SECONDS)),
      key,
    }
    return c.json(body, 201)
  })

  // Passo 2 do upload: confere no R2 que o arquivo chegou e grava na faixa.
  // O tamanho é checado aqui porque a URL pré-assinada não limita o tamanho.
  app.post(`/tracks/:id{${TRACK_ID_PATTERN}}/uploads/complete`, async (c) => {
    const { kind, key } = await parseJson(
      c,
      z.object({ kind: z.enum(['audio', 'cover']), key: z.string().min(1) }),
    )
    const userId = c.get('userId')
    const trackId = c.req.param('id')

    // O cliente só pode confirmar chaves dentro do próprio prefixo e da própria faixa
    const folder = kind === 'audio' ? 'tracks' : 'covers'
    if (!key.startsWith(`users/${userId}/${folder}/${trackId}.`)) {
      throw invalidRequest('key não pertence a essa faixa.')
    }

    const row = await getTrackRow(c.env.DB, userId, trackId)
    if (!row || row.deleted_at !== null) {
      throw notFound('Faixa')
    }

    const object = await c.env.MEDIA.head(key)
    if (!object) {
      throw new ApiFailure(
        409,
        'upload_missing',
        'O arquivo ainda não chegou ao storage.',
      )
    }

    if (object.size > LIMITS[kind].maxBytes) {
      await c.env.MEDIA.delete(key)
      throw new ApiFailure(
        413,
        'too_large',
        `Arquivo maior que ${LIMITS[kind].maxBytes} bytes.`,
      )
    }

    const completedAt = now()
    await setTrackObject(c.env.DB, {
      userId,
      trackId,
      kind,
      key,
      sizeBytes: object.size,
      now: completedAt,
    })

    const updated = await getTrackRow(c.env.DB, userId, trackId)
    return c.json(toCloudTrack(updated ?? row))
  })

  app.get(`/tracks/:id{${TRACK_ID_PATTERN}}/stream`, async (c) => {
    const row = await getTrackRow(c.env.DB, c.get('userId'), c.req.param('id'))

    if (!row || row.deleted_at !== null || !row.audio_key) {
      throw notFound('Áudio da faixa')
    }

    return c.json(
      await getSigner(c).signGet(row.audio_key, STREAM_URL_TTL_SECONDS),
    )
  })

  app.get(`/tracks/:id{${TRACK_ID_PATTERN}}/cover`, async (c) => {
    const row = await getTrackRow(c.env.DB, c.get('userId'), c.req.param('id'))

    if (!row || row.deleted_at !== null || !row.cover_key) {
      throw notFound('Capa da faixa')
    }

    return c.json(
      await getSigner(c).signGet(row.cover_key, COVER_URL_TTL_SECONDS),
    )
  })

  return app
}
