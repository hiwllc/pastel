import { MAX_PLAYLIST_TRACKS, type PlaylistListResponse } from '@pastel/shared'
import { Hono } from 'hono'
import { z } from 'zod'
import {
  getPlaylist,
  listPlaylists,
  replacePlaylist,
  softDeletePlaylist,
} from '../db'
import type { AppEnv } from '../env'
import { invalidRequest, notFound } from '../errors'
import { parseJson } from '../validation'

// UUID em minúsculo, gerado no cliente
const PLAYLIST_ID_PATTERN =
  '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'

const playlistSchema = z.object({
  name: z.string().trim().min(1).max(200),
  trackIds: z
    .array(z.string().regex(/^[0-9a-f]{64}$/, 'id de faixa inválido'))
    .max(MAX_PLAYLIST_TRACKS)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      'a mesma faixa aparece mais de uma vez',
    ),
})

export function playlistRoutes(now: () => number) {
  const app = new Hono<AppEnv>()

  app.get('/playlists', async (c) => {
    const since = c.req.query('updatedSince')
    const updatedSince = since === undefined ? null : Number(since)

    if (updatedSince !== null && !Number.isFinite(updatedSince)) {
      throw invalidRequest(
        'updatedSince precisa ser um timestamp em milissegundos.',
      )
    }

    const serverTime = now()
    const body: PlaylistListResponse = {
      playlists: await listPlaylists(c.env.DB, c.get('userId'), updatedSince),
      serverTime,
    }
    return c.json(body)
  })

  app.get(`/playlists/:id{${PLAYLIST_ID_PATTERN}}`, async (c) => {
    const playlist = await getPlaylist(
      c.env.DB,
      c.get('userId'),
      c.req.param('id'),
    )

    if (!playlist || playlist.deletedAt !== null) {
      throw notFound('Playlist')
    }

    return c.json(playlist)
  })

  // Idempotente: o desktop manda o estado atual inteiro a cada mudança
  app.put(`/playlists/:id{${PLAYLIST_ID_PATTERN}}`, async (c) => {
    const input = await parseJson(c, playlistSchema)
    const playlist = await replacePlaylist(c.env.DB, {
      userId: c.get('userId'),
      playlistId: c.req.param('id'),
      name: input.name,
      trackIds: input.trackIds,
      now: now(),
    })
    return c.json(playlist)
  })

  // Remoção suave: as faixas continuam (podem estar em outras playlists);
  // quem decide apagar faixa é o desktop, pelos motivos (pins) dele
  app.delete(`/playlists/:id{${PLAYLIST_ID_PATTERN}}`, async (c) => {
    const userId = c.get('userId')
    const playlistId = c.req.param('id')
    const playlist = await getPlaylist(c.env.DB, userId, playlistId)

    if (!playlist || playlist.deletedAt !== null) {
      throw notFound('Playlist')
    }

    await softDeletePlaylist(c.env.DB, userId, playlistId, now())
    return c.body(null, 204)
  })

  return app
}
