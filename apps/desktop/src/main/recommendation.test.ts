import { describe, expect, it } from 'vitest'
import {
  pickRecommendation,
  type RecommendationCandidate,
  scoreCandidate,
  splitArtists,
} from './recommendation'

const NOW = 1_800_000_000_000
const DAY = 24 * 60 * 60 * 1000

function track(
  id: number,
  genre: string | null,
  artist = 'Someone',
  lastPlayedAt: number | null = null,
): RecommendationCandidate {
  return { id, genre, artist, lastPlayedAt }
}

describe('recommendation', () => {
  it('splits collaborations into individual artists', () => {
    expect(splitArtists('Armin van Buuren, Punctual feat. Alika')).toEqual([
      'armin van buuren',
      'punctual',
      'alika',
    ])
    expect(splitArtists('A & B vs. C')).toEqual(['a', 'b', 'c'])
  })

  it('scores same genre above shared artist above nothing in common', () => {
    const seeds = [track(1, 'Trance', 'Armin van Buuren', NOW - 2 * DAY)]
    const sameGenre = scoreCandidate(
      track(2, 'Trance', 'Other', NOW - 2 * DAY),
      seeds,
      NOW,
    )
    const sameArtist = scoreCandidate(
      track(3, 'Bass House', 'Armin van Buuren', NOW - 2 * DAY),
      seeds,
      NOW,
    )
    const nothing = scoreCandidate(
      track(4, 'Bass House', 'Other', NOW - 2 * DAY),
      seeds,
      NOW,
    )

    expect(sameGenre).toBeGreaterThan(sameArtist)
    expect(sameArtist).toBeGreaterThan(nothing)
  })

  it('prefers tracks not played recently', () => {
    const seeds = [track(1, 'Trance')]
    const playedToday = scoreCandidate(
      track(2, 'Trance', 'X', NOW - 1000),
      seeds,
      NOW,
    )
    const neverPlayed = scoreCandidate(
      track(3, 'Trance', 'X', null),
      seeds,
      NOW,
    )

    expect(neverPlayed).toBeGreaterThan(playedToday)
  })

  it('picks a track of the same genre as the playlist that just ended', () => {
    const candidates = [
      track(1, 'Trance'),
      track(2, 'Trance'),
      track(3, 'Trance'),
      track(10, 'Bass House'),
      track(11, 'Bass House'),
      track(12, 'Trance'),
    ]

    for (const random of [0, 0.5, 0.99]) {
      expect(
        pickRecommendation({
          candidates,
          seedTrackIds: [1, 2, 3],
          excludeTrackIds: [],
          now: NOW,
          random: () => random,
        }),
      ).toBe(12)
    }
  })

  it('never returns a seed or an excluded track', () => {
    const candidates = [
      track(1, 'Trance'),
      track(2, 'Trance'),
      track(3, 'Trance'),
    ]

    expect(
      pickRecommendation({
        candidates,
        seedTrackIds: [1],
        excludeTrackIds: [2],
        now: NOW,
        random: () => 0,
      }),
    ).toBe(3)
  })

  it('returns null when every track was already played', () => {
    expect(
      pickRecommendation({
        candidates: [track(1, 'Trance')],
        seedTrackIds: [1],
        excludeTrackIds: [],
        now: NOW,
        random: () => 0,
      }),
    ).toBeNull()
  })

  it('still recommends something when nothing matches the seeds', () => {
    expect(
      pickRecommendation({
        candidates: [track(1, 'Trance'), track(2, 'Bass House')],
        seedTrackIds: [1],
        excludeTrackIds: [],
        now: NOW,
        random: () => 0,
      }),
    ).toBe(2)
  })
})
