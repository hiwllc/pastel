import { EmptyPlaylist } from '@renderer/components/empty-playlist'
import { Header } from '@renderer/components/header'
import { TrackCard } from '@renderer/components/track-card'
import { useVirtualizer } from '@tanstack/react-virtual'
import { FolderOpen } from 'phosphor-react'
import { useLayoutEffect, useRef, useState } from 'react'
import { useLibrary } from '../library-context'
import { useMainScrollRef } from '../main-scroll-context'
import { usePlayer } from '../player-context'
import { usePlaylists } from '../playlist-context'

const ESTIMATED_ROW_HEIGHT = 64

function formatScanPath(path: string): string {
  return path.split(/[/\\]/).filter(Boolean).slice(-2).join('/')
}

export function LibraryPage() {
  const {
    tracks,
    total,
    hasMore,
    isLoading,
    isLoadingMore,
    isScanning,
    scanProgress,
    search,
    setSearch,
    error,
    loadMore: loadMoreTracks,
    scan: selectDirectory,
    deleteTrack,
    toggleLiked,
  } = useLibrary()
  const { currentTrack, isPlaying, play } = usePlayer()
  const { playlists, addTrackToPlaylist } = usePlaylists()

  const mainScrollRef = useMainScrollRef()
  const listStartRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measures scrollMargin whenever content above the list can change height, not because these values are read directly
  useLayoutEffect(() => {
    setScrollMargin(listStartRef.current?.offsetTop ?? 0)
  }, [error, isLoading, isScanning, tracks.length])

  const virtualizer = useVirtualizer({
    count: tracks.length,
    getScrollElement: () => mainScrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
    scrollMargin,
  })

  return (
    <>
      <Header
        title="Biblioteca"
        searchValue={search}
        onSearchChange={setSearch}
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10">
        <div className="mb-6 flex items-center justify-between gap-4">
          <p className="text-xs text-pastel-400">
            {total} {total === 1 ? 'música' : 'músicas'}
          </p>

          {isScanning && scanProgress ? (
            <p
              className="truncate text-xs text-pastel-400"
              title={scanProgress.currentPath}
            >
              Indexando: {formatScanPath(scanProgress.currentPath)}
            </p>
          ) : null}

          {tracks.length > 0 ? (
            <button
              type="button"
              onClick={selectDirectory}
              disabled={isScanning}
              className="flex shrink-0 items-center gap-2 rounded-md bg-pastel-200 px-3 py-2 text-xs text-pastel-600 transition-colors hover:bg-pastel-300 disabled:opacity-60"
            >
              <FolderOpen size={14} />
              {isScanning ? 'Indexando...' : 'Adicionar pasta'}
            </button>
          ) : null}
        </div>

        {error ? (
          <p className="mb-4 rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700">
            {error}
          </p>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando biblioteca...</p>
        ) : null}

        {!isLoading && tracks.length === 0 && search ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Nenhuma música encontrada para "{search}".
            </p>
          </div>
        ) : null}

        {!isLoading && tracks.length === 0 && !search ? (
          <div className="grid place-items-center py-20">
            <EmptyPlaylist
              isScanning={isScanning}
              onSelect={selectDirectory}
              currentFile={
                scanProgress ? formatScanPath(scanProgress.currentPath) : null
              }
            />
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
                      isLiked={track.likedAt !== null}
                      onToggleLike={() => toggleLiked(track.id)}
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
                        {
                          key: 'delete',
                          label: 'Remover da biblioteca',
                          confirmLabel: 'Confirmar remoção?',
                          destructive: true,
                          onSelect: () => deleteTrack(track.id),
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
              onClick={loadMoreTracks}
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
