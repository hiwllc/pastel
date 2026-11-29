import { Header } from '@renderer/components/header'
import { TrackCard } from '@renderer/components/track-card'
import { useVirtualizer } from '@tanstack/react-virtual'
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import type { LibraryTrack } from '../../../shared/library'
import { useLibrary } from '../library-context'
import { useMainScrollRef } from '../main-scroll-context'
import { usePlayer } from '../player-context'
import { usePlaylists } from '../playlist-context'

const PAGE_SIZE = 50
const ESTIMATED_ROW_HEIGHT = 64
const SEARCH_DEBOUNCE_MS = 300

export function LikedPage() {
  const { toggleLiked } = useLibrary()
  const { currentTrack, isPlaying, play } = usePlayer()
  const { playlists, addTrackToPlaylist } = usePlaylists()

  const [tracks, setTracks] = useState<Array<LibraryTrack>>([])
  const [total, setTotal] = useState(0)
  const [isLoading, setIsLoading] = useState(true)
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')

  useEffect(() => {
    const timeout = setTimeout(() => {
      setDebouncedSearch(search)
    }, SEARCH_DEBOUNCE_MS)

    return () => clearTimeout(timeout)
  }, [search])

  const loadFirstPage = useCallback(async () => {
    try {
      setError(null)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: 0,
        onlyLiked: true,
        search: debouncedSearch || undefined,
      })
      setTracks(result.tracks)
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar suas músicas favoritas.')
    } finally {
      setIsLoading(false)
    }
  }, [debouncedSearch])

  useEffect(() => {
    void loadFirstPage()
  }, [loadFirstPage])

  const loadMore = useCallback(async () => {
    try {
      setIsLoadingMore(true)
      const result = await window.api.library.list({
        limit: PAGE_SIZE,
        offset: tracks.length,
        onlyLiked: true,
        search: debouncedSearch || undefined,
      })
      setTracks((current) => [...current, ...result.tracks])
      setTotal(result.total)
    } catch {
      setError('Não foi possível carregar mais músicas.')
    } finally {
      setIsLoadingMore(false)
    }
  }, [tracks.length, debouncedSearch])

  const handleUnlike = async (trackId: number) => {
    await toggleLiked(trackId)
    setTracks((current) => current.filter((track) => track.id !== trackId))
    setTotal((current) => Math.max(0, current - 1))
  }

  const mainScrollRef = useMainScrollRef()
  const listStartRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measures scrollMargin whenever content above the list can change height, not because these values are read directly
  useLayoutEffect(() => {
    setScrollMargin(listStartRef.current?.offsetTop ?? 0)
  }, [error, isLoading, tracks.length])

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => mainScrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
    scrollMargin,
  })

  const hasMore = tracks.length < total

  return (
    <>
      <Header
        title="Suas Músicas Favoritas"
        searchValue={search}
        onSearchChange={setSearch}
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10">
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="text-xs text-pastel-400">
            {total} {total === 1 ? 'música' : 'músicas'}
          </p>
        </div>

        {error ? (
          <p className="mb-4 rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700">
            {error}
          </p>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando...</p>
        ) : null}

        {!isLoading && tracks.length === 0 && search ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Nenhuma música encontrada para "{search}".
            </p>
          </div>
        ) : null}

        {!isLoading && tracks.length === 0 && !search ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Você ainda não curtiu nenhuma música.
            </p>
          </div>
        ) : null}

        {!isLoading && tracks.length > 0 ? (
          <div ref={listStartRef}>
            <div
              style={{
                height: virtualizer.getTotalSize(),
                position: 'relative',
                width: '100%',
              }}
            >
              {virtualizer.getVirtualItems().map((virtualItem) => {
                const track = tracks[virtualItem.index]

                return (
                  <div
                    key={track.id}
                    data-index={virtualItem.index}
                    ref={virtualizer.measureElement}
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      width: '100%',
                      transform: `translateY(${virtualItem.start - scrollMargin}px)`,
                    }}
                  >
                    <TrackCard
                      track={{
                        title: track.title,
                        artist: track.artist,
                        url: track.path,
                        coverUrl: track.coverUrl,
                        duration: track.duration,
                        order: virtualItem.index + 1,
                      }}
                      onPlay={() => play(track)}
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked
                      onToggleLike={() => {
                        void handleUnlike(track.id)
                      }}
                      menuItems={[
                        {
                          key: 'add-to-playlist',
                          label: 'Adicionar à playlist',
                          items:
                            playlists.length > 0
                              ? playlists.map((playlist) => ({
                                  key: `playlist-${playlist.id}`,
                                  label: playlist.name,
                                  onSelect: () =>
                                    addTrackToPlaylist(playlist.id, track.id),
                                }))
                              : [
                                  {
                                    key: 'no-playlists',
                                    label: 'Nenhuma playlist ainda',
                                  },
                                ],
                        },
                      ]}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}

        {!isLoading && hasMore ? (
          <div className="mt-4 flex justify-center">
            <button
              type="button"
              onClick={loadMore}
              disabled={isLoadingMore}
              className="rounded-md bg-pastel-200 px-4 py-2 text-xs text-pastel-600 transition-colors hover:bg-pastel-300 disabled:opacity-60"
            >
              {isLoadingMore ? 'Carregando...' : 'Carregar mais'}
            </button>
          </div>
        ) : null}
      </div>
    </>
  )
}
