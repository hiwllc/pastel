import { DropdownMenu } from '@renderer/components/dropdown-menu'
import { Header } from '@renderer/components/header'
import { PlaylistCloudStatus } from '@renderer/components/playlist-cloud-status'
import { Tooltip } from '@renderer/components/tooltip'
import { TrackCard } from '@renderer/components/track-card'
import { useVirtualizer } from '@tanstack/react-virtual'
import { DotsThree } from 'phosphor-react'
import {
  type KeyboardEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import type { LibraryTrack } from '../../../shared/library'
import { useCloud } from '../cloud-context'
import { useLibrary } from '../library-context'
import { useMainScrollRef } from '../main-scroll-context'
import { usePlayer } from '../player-context'
import { usePlaylists } from '../playlist-context'
import { useAddToPlaylistMenuItem } from '../use-add-to-playlist-menu-item'
import { useCloudMenuItems } from '../use-cloud-menu-items'

const ESTIMATED_ROW_HEIGHT = 64

export function PlaylistPage() {
  const params = useParams<{ id: string }>()
  const playlistId = Number(params.id)
  const navigate = useNavigate()
  const {
    playlists,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    reorderPlaylistTracks,
  } = usePlaylists()
  const { currentTrack, isPlaying, play } = usePlayer()
  const { toggleLiked, subscribeLikedChange } = useLibrary()
  const buildCloudItems = useCloudMenuItems({
    // Tirar desta playlist pela nuvem também atualiza a lista aberta
    onRemoveFromPlaylist: (targetPlaylistId, trackId) => {
      if (targetPlaylistId === playlistId) {
        void handleRemoveTrack(trackId)
      } else {
        void removeTrackFromPlaylist(targetPlaylistId, trackId)
      }
    },
  })
  const {
    connection: cloudConnection,
    getStatus: getCloudStatus,
    getPlaylistStatus,
    syncPlaylist,
    unsyncPlaylist,
  } = useCloud()
  const buildAddToPlaylistItem = useAddToPlaylistMenuItem({
    excludePlaylistId: playlistId,
  })

  const playlist = playlists.find((item) => item.id === playlistId)

  const [tracks, setTracks] = useState<Array<LibraryTrack>>([])
  const playlistCloudStatus = getPlaylistStatus(playlistId)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isRenaming, setIsRenaming] = useState(false)
  const [renameValue, setRenameValue] = useState('')
  const [search, setSearch] = useState('')

  const filteredTracks = search
    ? tracks.filter((track) => {
        const term = search.toLowerCase()
        return (
          track.title.toLowerCase().includes(term) ||
          track.artist.toLowerCase().includes(term)
        )
      })
    : tracks

  const loadTracks = useCallback(async () => {
    try {
      setError(null)
      const result = await window.api.playlist.tracks(playlistId)
      setTracks(result)
    } catch {
      setError('Não foi possível carregar as faixas da playlist.')
    } finally {
      setIsLoading(false)
    }
  }, [playlistId])

  useEffect(() => {
    setIsLoading(true)
    void loadTracks()
  }, [loadTracks])

  const mainScrollRef = useMainScrollRef()
  const listStartRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measures scrollMargin whenever content above the list can change height, not because these values are read directly
  useLayoutEffect(() => {
    setScrollMargin(listStartRef.current?.offsetTop ?? 0)
  }, [error, isLoading, filteredTracks.length])

  const virtualizer = useVirtualizer({
    count: filteredTracks.length,
    getScrollElement: () => mainScrollRef.current,
    estimateSize: () => ESTIMATED_ROW_HEIGHT,
    overscan: 8,
    scrollMargin,
  })

  const startRenaming = () => {
    setRenameValue(playlist?.name ?? '')
    setIsRenaming(true)
  }

  const submitRename = async () => {
    const name = renameValue.trim()
    setIsRenaming(false)

    if (name && name !== playlist?.name) {
      await renamePlaylist(playlistId, name)
    }
  }

  const handleRenameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      void submitRename()
    } else if (event.key === 'Escape') {
      setIsRenaming(false)
    }
  }

  const handleDeletePlaylist = async () => {
    await deletePlaylist(playlistId)
    navigate('/library')
  }

  const handleRemoveTrack = async (trackId: number) => {
    await removeTrackFromPlaylist(playlistId, trackId)
    setTracks((current) => current.filter((track) => track.id !== trackId))
  }

  // Cobre likes feitos aqui e em qualquer outro lugar (ex.: coração do Player)
  useEffect(
    () =>
      subscribeLikedChange(({ id, likedAt }) => {
        setTracks((current) =>
          current.map((track) =>
            track.id === id ? { ...track, likedAt } : track,
          ),
        )
      }),
    [subscribeLikedChange],
  )

  const handleToggleLike = async (trackId: number) => {
    await toggleLiked(trackId)
  }

  const moveTrack = async (trackId: number, direction: -1 | 1) => {
    const index = tracks.findIndex((track) => track.id === trackId)
    const targetIndex = index + direction

    if (index === -1 || targetIndex < 0 || targetIndex >= tracks.length) {
      return
    }

    const reordered = [...tracks]
    const [moved] = reordered.splice(index, 1)
    reordered.splice(targetIndex, 0, moved)

    setTracks(reordered)
    await reorderPlaylistTracks(
      playlistId,
      reordered.map((track) => track.id),
    )
  }

  if (!playlist) {
    return (
      <>
        <Header title="Playlist" />
        <div className="flex items-center justify-center py-20 px-4 sm:px-6 md:px-10">
          <p className="text-sm text-pastel-400">Playlist não encontrada.</p>
        </div>
      </>
    )
  }

  return (
    <>
      <Header
        title="Playlist"
        searchValue={search}
        onSearchChange={setSearch}
      />

      <div className="px-4 sm:px-6 md:px-10 pb-10">
        <div className="mb-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            {isRenaming ? (
              <input
                // biome-ignore lint/a11y/noAutofocus: opening this input is an explicit user action (clicking "Renomear playlist"), not page load
                autoFocus
                value={renameValue}
                onChange={(event) => setRenameValue(event.target.value)}
                onKeyDown={handleRenameKeyDown}
                onBlur={submitRename}
                className="rounded-md bg-pastel-200 px-2 py-1 text-lg text-pastel-900 outline-none"
              />
            ) : (
              <h2 className="text-lg font-medium text-pastel-900">
                {playlist.name}
              </h2>
            )}
            <p className="text-xs text-pastel-400">
              {playlist.trackCount}{' '}
              {playlist.trackCount === 1 ? 'música' : 'músicas'}
            </p>
            {playlistCloudStatus ? (
              <PlaylistCloudStatus status={playlistCloudStatus} />
            ) : null}
          </div>

          <Tooltip label="Opções da playlist">
            <DropdownMenu
              trigger={<DotsThree size={20} className="text-pastel-500" />}
              ariaLabel="Opções da playlist"
              items={[
                {
                  key: 'rename',
                  label: 'Renomear playlist',
                  onSelect: startRenaming,
                },
                ...(cloudConnection
                  ? [
                      playlistCloudStatus
                        ? {
                            key: 'cloud-unsync',
                            label: 'Parar de sincronizar com a nuvem',
                            confirmLabel: 'Confirmar? Sai da nuvem',
                            destructive: true,
                            onSelect: () => {
                              void unsyncPlaylist(playlistId)
                            },
                          }
                        : {
                            key: 'cloud-sync',
                            label: 'Sincronizar com a nuvem',
                            onSelect: () => {
                              void syncPlaylist(playlistId)
                            },
                          },
                    ]
                  : []),
                {
                  key: 'delete',
                  label: 'Excluir playlist',
                  confirmLabel: 'Confirmar exclusão?',
                  destructive: true,
                  onSelect: () => {
                    void handleDeletePlaylist()
                  },
                },
              ]}
            />
          </Tooltip>
        </div>

        {error ? (
          <p className="mb-4 rounded-lg bg-accent-pink/20 px-4 py-3 text-xs text-pastel-700">
            {error}
          </p>
        ) : null}

        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando faixas...</p>
        ) : null}

        {!isLoading && tracks.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Nenhuma faixa nesta playlist ainda.
            </p>
          </div>
        ) : null}

        {!isLoading && tracks.length > 0 && filteredTracks.length === 0 ? (
          <div className="py-20 text-center">
            <p className="text-sm text-pastel-400">
              Nenhuma faixa encontrada para "{search}".
            </p>
          </div>
        ) : null}

        {!isLoading && filteredTracks.length > 0 ? (
          <div ref={listStartRef}>
            <div
              style={{
                height: virtualizer.getTotalSize(),
                position: 'relative',
                width: '100%',
              }}
            >
              {virtualizer.getVirtualItems().map((virtualItem) => {
                const track = filteredTracks[virtualItem.index]
                const trueIndex = tracks.findIndex(
                  (item) => item.id === track.id,
                )

                return (
                  <div
                    key={track.id}
                    data-index={virtualItem.index}
                    ref={virtualizer.measureElement}
                    className="pb-px"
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
                      onPlay={() =>
                        play(track, {
                          id: playlistId,
                          name: playlist.name,
                          queue: tracks,
                        })
                      }
                      isActive={currentTrack?.id === track.id}
                      isPlaying={isPlaying}
                      isLiked={track.likedAt !== null}
                      onToggleLike={() => {
                        void handleToggleLike(track.id)
                      }}
                      cloudStatus={getCloudStatus(track.id)}
                      menuItems={[
                        buildAddToPlaylistItem(track.id),
                        ...buildCloudItems(track.id),
                        ...(trueIndex > 0
                          ? [
                              {
                                key: 'move-up',
                                label: 'Mover para cima',
                                onSelect: () => {
                                  void moveTrack(track.id, -1)
                                },
                              },
                            ]
                          : []),
                        ...(trueIndex < tracks.length - 1
                          ? [
                              {
                                key: 'move-down',
                                label: 'Mover para baixo',
                                onSelect: () => {
                                  void moveTrack(track.id, 1)
                                },
                              },
                            ]
                          : []),
                        {
                          key: 'remove',
                          label: 'Remover da playlist',
                          confirmLabel: 'Confirmar remoção?',
                          destructive: true,
                          onSelect: () => {
                            void handleRemoveTrack(track.id)
                          },
                        },
                      ]}
                    />
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </>
  )
}
