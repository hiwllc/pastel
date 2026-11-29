import { splitGenres } from './genre'

export type RecommendationCandidate = {
  id: number
  artist: string
  genre: string | null
  lastPlayedAt: number | null
}

type PickParams = {
  candidates: Array<RecommendationCandidate>
  seedTrackIds: Array<number>
  excludeTrackIds: Array<number>
  now: number
  // Injetado pra deixar o sorteio testável (Math.random em produção)
  random: () => number
}

const DAY_MS = 24 * 60 * 60 * 1000
const GENRE_WEIGHT = 3
const ARTIST_WEIGHT = 2
// Quantas das melhores entram no sorteio final: evita tocar sempre a mesma
// faixa "campeã" pra uma mesma seed, sem descer pra faixas que não combinam
const TOP_POOL_SIZE = 8

// "Armin van Buuren, Punctual feat. Alika" → ["armin van buuren", "punctual", "alika"]
export function splitArtists(artist: string): Array<string> {
  return artist
    .split(/,|&|\s+(?:feat\.?|ft\.?|vs\.?|x|and)\s+/i)
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name && name !== 'artista desconhecido')
}

// Heurística simples, sem análise de áudio (ver CLAUDE.md "Recomendações"):
// mesmo gênero das faixas recentes pesa mais, artista em comum pesa menos,
// e faixas tocadas há pouco tempo perdem ponto pra não repetir
export function scoreCandidate(
  candidate: RecommendationCandidate,
  seeds: Array<RecommendationCandidate>,
  now: number,
): number {
  if (seeds.length === 0) {
    return 0
  }

  const genreFrequency = new Map<string, number>()
  const seedArtists = new Set<string>()

  for (const seed of seeds) {
    for (const genre of new Set(
      splitGenres(seed.genre).map((g) => g.toLowerCase()),
    )) {
      genreFrequency.set(genre, (genreFrequency.get(genre) ?? 0) + 1)
    }
    for (const artist of splitArtists(seed.artist)) {
      seedArtists.add(artist)
    }
  }

  const genreShare = Math.max(
    0,
    ...splitGenres(candidate.genre).map(
      (genre) => (genreFrequency.get(genre.toLowerCase()) ?? 0) / seeds.length,
    ),
  )
  const sharesArtist = splitArtists(candidate.artist).some((artist) =>
    seedArtists.has(artist),
  )

  let freshness = 0
  if (
    candidate.lastPlayedAt === null ||
    now - candidate.lastPlayedAt > 7 * DAY_MS
  ) {
    freshness = 1
  } else if (now - candidate.lastPlayedAt < DAY_MS) {
    freshness = -1
  }

  return (
    genreShare * GENRE_WEIGHT + (sharesArtist ? ARTIST_WEIGHT : 0) + freshness
  )
}

export function pickRecommendation({
  candidates,
  seedTrackIds,
  excludeTrackIds,
  now,
  random,
}: PickParams): number | null {
  const seedIds = new Set(seedTrackIds)
  const excluded = new Set([...excludeTrackIds, ...seedTrackIds])
  const seeds = candidates.filter((candidate) => seedIds.has(candidate.id))
  const pool = candidates.filter((candidate) => !excluded.has(candidate.id))

  if (pool.length === 0) {
    return null
  }

  const ranked = pool
    .map((candidate) => ({
      id: candidate.id,
      score: scoreCandidate(candidate, seeds, now),
    }))
    .sort((a, b) => b.score - a.score)

  // Só sorteia entre as que empatam no topo ou ficam até 1 ponto abaixo dele,
  // limitado a TOP_POOL_SIZE
  const best = ranked[0].score
  const top = ranked
    .filter((entry) => entry.score >= best - 1)
    .slice(0, TOP_POOL_SIZE)

  return top[Math.floor(random() * top.length)]?.id ?? top[0].id
}
