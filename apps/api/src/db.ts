import type {
  CloudPlaylist,
  CloudTrack,
  Device,
  TrackActivity,
  TrackMetadataInput,
} from '@pastel/shared'

// Único módulo que fala SQL. Toda query de dado de usuário filtra por user_id.

type TrackRow = {
  id: string
  title: string
  artist: string
  album: string | null
  genre: string | null
  duration_ms: number | null
  audio_key: string | null
  cover_key: string | null
  size_bytes: number | null
  liked_at: number | null
  liked_changed_at: number | null
  last_played_at: number | null
  updated_at: number
  deleted_at: number | null
}

type DeviceRow = {
  id: string
  name: string
  created_at: number
  last_seen_at: number | null
}

export function toCloudTrack(row: TrackRow): CloudTrack {
  return {
    id: row.id,
    title: row.title,
    artist: row.artist,
    album: row.album,
    genre: row.genre,
    durationMs: row.duration_ms,
    sizeBytes: row.size_bytes,
    hasAudio: row.audio_key !== null,
    hasCover: row.cover_key !== null,
    likedAt: row.liked_at,
    likedChangedAt: row.liked_changed_at,
    lastPlayedAt: row.last_played_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

function toDevice(row: DeviceRow, currentDeviceId: string): Device {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    lastSeenAt: row.last_seen_at,
    current: row.id === currentDeviceId,
  }
}

// ---------- usuários ----------

// Modo de um usuário só: o "dono" é o primeiro usuário criado
export async function getOrCreateOwnerUser(
  db: D1Database,
  now: number,
): Promise<string> {
  const existing = await db
    .prepare('SELECT id FROM users ORDER BY created_at ASC, rowid ASC LIMIT 1')
    .first<{ id: string }>()

  if (existing) {
    return existing.id
  }

  const id = crypto.randomUUID()
  await db
    .prepare('INSERT INTO users (id, created_at) VALUES (?, ?)')
    .bind(id, now)
    .run()
  return id
}

// ---------- dispositivos ----------

export async function insertDevice(
  db: D1Database,
  params: { userId: string; name: string; tokenHash: string; now: number },
): Promise<Device> {
  const id = crypto.randomUUID()
  await db
    .prepare(
      'INSERT INTO devices (user_id, id, name, token_hash, created_at) VALUES (?, ?, ?, ?, ?)',
    )
    .bind(params.userId, id, params.name, params.tokenHash, params.now)
    .run()

  return {
    id,
    name: params.name,
    createdAt: params.now,
    lastSeenAt: null,
    current: true,
  }
}

export async function findActiveDeviceByTokenHash(
  db: D1Database,
  tokenHash: string,
): Promise<{
  userId: string
  deviceId: string
  lastSeenAt: number | null
} | null> {
  const row = await db
    .prepare(
      'SELECT user_id, id, last_seen_at FROM devices WHERE token_hash = ? AND revoked_at IS NULL',
    )
    .bind(tokenHash)
    .first<{ user_id: string; id: string; last_seen_at: number | null }>()

  return row
    ? { userId: row.user_id, deviceId: row.id, lastSeenAt: row.last_seen_at }
    : null
}

export async function touchDevice(
  db: D1Database,
  userId: string,
  deviceId: string,
  now: number,
): Promise<void> {
  await db
    .prepare('UPDATE devices SET last_seen_at = ? WHERE user_id = ? AND id = ?')
    .bind(now, userId, deviceId)
    .run()
}

export async function listDevices(
  db: D1Database,
  userId: string,
  currentDeviceId: string,
): Promise<Array<Device>> {
  const { results } = await db
    .prepare(
      'SELECT id, name, created_at, last_seen_at FROM devices WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at ASC, rowid ASC',
    )
    .bind(userId)
    .all<DeviceRow>()

  return results.map((row) => toDevice(row, currentDeviceId))
}

export async function revokeDevice(
  db: D1Database,
  userId: string,
  deviceId: string,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      'UPDATE devices SET revoked_at = ? WHERE user_id = ? AND id = ? AND revoked_at IS NULL',
    )
    .bind(now, userId, deviceId)
    .run()

  return (result.meta.changes ?? 0) > 0
}

// ---------- pareamento ----------

export async function insertPairingCode(
  db: D1Database,
  params: {
    codeHash: string
    userId: string
    deviceId: string
    expiresAt: number
  },
): Promise<void> {
  await db
    .prepare(
      'INSERT INTO pairing_codes (code_hash, user_id, created_by_device_id, expires_at) VALUES (?, ?, ?, ?)',
    )
    .bind(params.codeHash, params.userId, params.deviceId, params.expiresAt)
    .run()
}

// Uso único: o código é apagado na mesma query que o lê
export async function takePairingCode(
  db: D1Database,
  codeHash: string,
  now: number,
): Promise<string | null> {
  const row = await db
    .prepare(
      'DELETE FROM pairing_codes WHERE code_hash = ? RETURNING user_id, expires_at',
    )
    .bind(codeHash)
    .first<{ user_id: string; expires_at: number }>()

  return row && row.expires_at >= now ? row.user_id : null
}

// ---------- faixas ----------

const TRACK_COLUMNS =
  'id, title, artist, album, genre, duration_ms, audio_key, cover_key, size_bytes, liked_at, liked_changed_at, last_played_at, updated_at, deleted_at'

export async function getTrackRow(
  db: D1Database,
  userId: string,
  trackId: string,
): Promise<TrackRow | null> {
  return db
    .prepare(`SELECT ${TRACK_COLUMNS} FROM tracks WHERE user_id = ? AND id = ?`)
    .bind(userId, trackId)
    .first<TrackRow>()
}

// Curtida que vale depois de um PUT. O reenvio de uma faixa não pode desfazer
// uma curtida mais nova feita em outro aparelho
function resolveLiked(
  existing: TrackRow | null,
  input: TrackMetadataInput,
  now: number,
): Pick<TrackRow, 'liked_at' | 'liked_changed_at'> {
  const current = {
    liked_at: existing?.liked_at ?? null,
    liked_changed_at: existing?.liked_changed_at ?? null,
  }
  if (input.likedAt === undefined) {
    return current
  }
  const changedAt =
    input.likedChangedAt == null ? null : Math.min(input.likedChangedAt, now)
  // Sem data de mudança (desktop antigo): só vale se a nuvem também não tem
  const wins =
    changedAt === null
      ? current.liked_changed_at === null
      : changedAt >= (current.liked_changed_at ?? current.liked_at ?? 0)
  return wins
    ? { liked_at: input.likedAt, liked_changed_at: changedAt }
    : current
}

// Campos opcionais ausentes no input mantêm o valor salvo; `null` explícito
// limpa. Exceções: curtida (resolveLiked) e última reprodução (vale a maior)
export async function upsertTrack(
  db: D1Database,
  userId: string,
  trackId: string,
  input: TrackMetadataInput,
  now: number,
): Promise<CloudTrack> {
  const existing = await getTrackRow(db, userId, trackId)
  const pick = <K extends keyof TrackMetadataInput>(
    key: K,
    current: TrackMetadataInput[K] | undefined,
  ) => (input[key] === undefined ? (current ?? null) : input[key])

  const row: TrackRow = {
    id: trackId,
    title: input.title,
    artist: input.artist,
    album: pick('album', existing?.album) as string | null,
    genre: pick('genre', existing?.genre) as string | null,
    duration_ms: pick('durationMs', existing?.duration_ms) as number | null,
    audio_key: existing?.audio_key ?? null,
    cover_key: existing?.cover_key ?? null,
    size_bytes: existing?.size_bytes ?? null,
    ...resolveLiked(existing, input, now),
    last_played_at:
      Math.max(
        existing?.last_played_at ?? 0,
        Math.min(input.lastPlayedAt ?? 0, now),
      ) || null,
    updated_at: now,
    deleted_at: null,
  }

  await db
    .prepare(
      `INSERT INTO tracks (user_id, ${TRACK_COLUMNS}) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT (user_id, id) DO UPDATE SET
         title = excluded.title, artist = excluded.artist, album = excluded.album,
         genre = excluded.genre, duration_ms = excluded.duration_ms,
         liked_at = excluded.liked_at, liked_changed_at = excluded.liked_changed_at,
         last_played_at = excluded.last_played_at,
         updated_at = excluded.updated_at, deleted_at = NULL`,
    )
    .bind(
      userId,
      row.id,
      row.title,
      row.artist,
      row.album,
      row.genre,
      row.duration_ms,
      row.audio_key,
      row.cover_key,
      row.size_bytes,
      row.liked_at,
      row.liked_changed_at,
      row.last_played_at,
      row.updated_at,
      row.deleted_at,
    )
    .run()

  return toCloudTrack(row)
}

// Cada UPDATE só pega se for mais novo que o que está salvo, então reenviar ou
// chegar fora de ordem não desfaz nada (e não mexe no updated_at à toa). As
// datas vêm do relógio do aparelho: no futuro, valem como agora, senão um
// relógio adiantado travaria a curtida até lá
export async function applyActivities(
  db: D1Database,
  userId: string,
  activities: Array<TrackActivity>,
  now: number,
): Promise<void> {
  const statements: Array<D1PreparedStatement> = []

  for (const { trackId, liked, lastPlayedAt } of activities) {
    if (liked) {
      const changedAt = Math.min(liked.changedAt, now)
      statements.push(
        db
          .prepare(
            `UPDATE tracks SET liked_at = ?, liked_changed_at = ?, updated_at = ?
             WHERE user_id = ? AND id = ? AND deleted_at IS NULL
               AND COALESCE(liked_changed_at, liked_at, 0) < ?`,
          )
          .bind(liked.likedAt, changedAt, now, userId, trackId, changedAt),
      )
    }
    if (lastPlayedAt !== undefined) {
      const playedAt = Math.min(lastPlayedAt, now)
      statements.push(
        db
          .prepare(
            `UPDATE tracks SET last_played_at = ?, updated_at = ?
             WHERE user_id = ? AND id = ? AND deleted_at IS NULL
               AND COALESCE(last_played_at, 0) < ?`,
          )
          .bind(playedAt, now, userId, trackId, playedAt),
      )
    }
  }

  if (statements.length > 0) {
    await db.batch(statements)
  }
}

// Com `updatedSince`, inclui as removidas (o sync precisa saber delas);
// sem, só as ativas
export async function listTracks(
  db: D1Database,
  userId: string,
  updatedSince: number | null,
): Promise<Array<CloudTrack>> {
  const statement =
    updatedSince === null
      ? db
          .prepare(
            `SELECT ${TRACK_COLUMNS} FROM tracks WHERE user_id = ? AND deleted_at IS NULL ORDER BY title ASC`,
          )
          .bind(userId)
      : db
          .prepare(
            `SELECT ${TRACK_COLUMNS} FROM tracks WHERE user_id = ? AND updated_at > ? ORDER BY updated_at ASC`,
          )
          .bind(userId, updatedSince)

  const { results } = await statement.all<TrackRow>()
  return results.map(toCloudTrack)
}

export async function setTrackObject(
  db: D1Database,
  params: {
    userId: string
    trackId: string
    kind: 'audio' | 'cover'
    key: string
    sizeBytes: number
    now: number
  },
): Promise<void> {
  const statement =
    params.kind === 'audio'
      ? db
          .prepare(
            'UPDATE tracks SET audio_key = ?, size_bytes = ?, updated_at = ? WHERE user_id = ? AND id = ?',
          )
          .bind(
            params.key,
            params.sizeBytes,
            params.now,
            params.userId,
            params.trackId,
          )
      : db
          .prepare(
            'UPDATE tracks SET cover_key = ?, updated_at = ? WHERE user_id = ? AND id = ?',
          )
          .bind(params.key, params.now, params.userId, params.trackId)

  await statement.run()
}

export async function softDeleteTrack(
  db: D1Database,
  userId: string,
  trackId: string,
  now: number,
): Promise<void> {
  await db
    .prepare(
      'UPDATE tracks SET deleted_at = ?, updated_at = ?, audio_key = NULL, cover_key = NULL, size_bytes = NULL WHERE user_id = ? AND id = ?',
    )
    .bind(now, now, userId, trackId)
    .run()
}

// ---------- playlists ----------

type PlaylistRow = {
  id: string
  name: string
  created_at: number
  updated_at: number
  deleted_at: number | null
}

// D1 aceita até 100 parâmetros por query: 5 por linha → 20 linhas por INSERT
const PLAYLIST_TRACKS_PER_INSERT = 20

// A posição é o índice com zeros à esquerda: o PUT substitui a lista inteira,
// então não precisa do índice fracionário que o schema previa pra edições
// concorrentes (o TEXT ordena igual)
const toPosition = (index: number) => index.toString().padStart(6, '0')

function toCloudPlaylist(
  row: PlaylistRow,
  trackIds: Array<string>,
): CloudPlaylist {
  return {
    id: row.id,
    name: row.name,
    trackIds,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
  }
}

async function getPlaylistTrackIds(
  db: D1Database,
  userId: string,
  playlistId: string,
): Promise<Array<string>> {
  const { results } = await db
    .prepare(
      'SELECT track_id FROM playlist_tracks WHERE user_id = ? AND playlist_id = ? ORDER BY position ASC',
    )
    .bind(userId, playlistId)
    .all<{ track_id: string }>()
  return results.map((row) => row.track_id)
}

export async function getPlaylist(
  db: D1Database,
  userId: string,
  playlistId: string,
): Promise<CloudPlaylist | null> {
  const row = await db
    .prepare(
      'SELECT id, name, created_at, updated_at, deleted_at FROM playlists WHERE user_id = ? AND id = ?',
    )
    .bind(userId, playlistId)
    .first<PlaylistRow>()

  if (!row) {
    return null
  }

  return toCloudPlaylist(
    row,
    row.deleted_at === null
      ? await getPlaylistTrackIds(db, userId, playlistId)
      : [],
  )
}

// Substitui nome e faixas numa transação só (batch do D1 é atômico): quem
// sincroniza nunca vê a playlist pela metade. Recria se estava removida.
export async function replacePlaylist(
  db: D1Database,
  params: {
    userId: string
    playlistId: string
    name: string
    trackIds: Array<string>
    now: number
  },
): Promise<CloudPlaylist> {
  const { userId, playlistId, name, trackIds, now } = params
  const statements: Array<D1PreparedStatement> = [
    db
      .prepare(
        `INSERT INTO playlists (user_id, id, name, created_at, updated_at, deleted_at)
         VALUES (?, ?, ?, ?, ?, NULL)
         ON CONFLICT (user_id, id) DO UPDATE SET
           name = excluded.name, updated_at = excluded.updated_at, deleted_at = NULL`,
      )
      .bind(userId, playlistId, name, now, now),
    db
      .prepare(
        'DELETE FROM playlist_tracks WHERE user_id = ? AND playlist_id = ?',
      )
      .bind(userId, playlistId),
  ]

  for (
    let start = 0;
    start < trackIds.length;
    start += PLAYLIST_TRACKS_PER_INSERT
  ) {
    const chunk = trackIds.slice(start, start + PLAYLIST_TRACKS_PER_INSERT)
    statements.push(
      db
        .prepare(
          `INSERT INTO playlist_tracks (user_id, playlist_id, track_id, position, updated_at) VALUES ${chunk
            .map(() => '(?, ?, ?, ?, ?)')
            .join(', ')}`,
        )
        .bind(
          ...chunk.flatMap((trackId, offset) => [
            userId,
            playlistId,
            trackId,
            toPosition(start + offset),
            now,
          ]),
        ),
    )
  }

  await db.batch(statements)

  return (await getPlaylist(db, userId, playlistId)) as CloudPlaylist
}

// Mesmo contrato de listTracks: com `updatedSince`, inclui as removidas
export async function listPlaylists(
  db: D1Database,
  userId: string,
  updatedSince: number | null,
): Promise<Array<CloudPlaylist>> {
  const filter =
    updatedSince === null ? 'p.deleted_at IS NULL' : 'p.updated_at > ?'
  const binds = updatedSince === null ? [userId] : [userId, updatedSince]

  const [{ results: rows }, { results: tracks }] = await Promise.all([
    db
      .prepare(
        `SELECT id, name, created_at, updated_at, deleted_at FROM playlists p
         WHERE p.user_id = ? AND ${filter} ORDER BY p.name ASC`,
      )
      .bind(...binds)
      .all<PlaylistRow>(),
    db
      .prepare(
        `SELECT pt.playlist_id, pt.track_id FROM playlist_tracks pt
         JOIN playlists p ON p.user_id = pt.user_id AND p.id = pt.playlist_id
         WHERE p.user_id = ? AND ${filter}
         ORDER BY pt.playlist_id, pt.position ASC`,
      )
      .bind(...binds)
      .all<{ playlist_id: string; track_id: string }>(),
  ])

  const byPlaylist = new Map<string, Array<string>>()
  for (const row of tracks) {
    const list = byPlaylist.get(row.playlist_id) ?? []
    list.push(row.track_id)
    byPlaylist.set(row.playlist_id, list)
  }

  return rows.map((row) => toCloudPlaylist(row, byPlaylist.get(row.id) ?? []))
}

export async function softDeletePlaylist(
  db: D1Database,
  userId: string,
  playlistId: string,
  now: number,
): Promise<void> {
  await db.batch([
    db
      .prepare(
        'UPDATE playlists SET deleted_at = ?, updated_at = ? WHERE user_id = ? AND id = ?',
      )
      .bind(now, now, userId, playlistId),
    db
      .prepare(
        'DELETE FROM playlist_tracks WHERE user_id = ? AND playlist_id = ?',
      )
      .bind(userId, playlistId),
  ])
}
