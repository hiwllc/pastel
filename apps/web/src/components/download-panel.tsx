import type { CloudPlaylist } from '@pastel/shared'
import { CheckCircle, CloudArrowDown, WarningCircle } from 'phosphor-react'
import { useState } from 'react'
import { useDownloads } from '../downloads-context'
import { useOnline } from '../use-online'
import { formatBytes } from '../utils'

// Baixar a playlist pra ouvir sem internet: botão quando desligado; com
// progresso e tamanho quando ligado
export function DownloadPanel({ playlist }: { playlist: CloudPlaylist }) {
  const { isOffline, setOffline, playlistStatus } = useDownloads()
  const online = useOnline()
  const [isConfirming, setIsConfirming] = useState(false)

  if (!isOffline(playlist.id)) {
    return (
      <button
        type="button"
        onClick={() => void setOffline(playlist.id, true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-pastel-200/70 px-4 py-2.5 text-sm font-medium text-pastel-700"
      >
        <CloudArrowDown size={18} /> Baixar pra ouvir offline
      </button>
    )
  }

  const status = playlistStatus(playlist)
  const isComplete = status.total > 0 && status.done === status.total
  const progress = status.total > 0 ? (status.done / status.total) * 100 : 0

  let label: string
  if (isComplete) {
    label = `Disponível offline · ${formatBytes(status.bytes)}`
  } else if (!online) {
    label = `Sem internet: ${status.done} de ${status.total} baixadas`
  } else if (status.failed > 0 && !status.isDownloading) {
    label = `${status.failed} não ${status.failed === 1 ? 'baixou' : 'baixaram'} · tenta de novo no próximo sync`
  } else {
    label = `Baixando ${status.done} de ${status.total} · ${formatBytes(status.bytes)}`
  }

  const Icon = isComplete
    ? CheckCircle
    : status.failed > 0
      ? WarningCircle
      : CloudArrowDown

  return (
    <div className="space-y-2 rounded-xl bg-pastel-100 px-4 py-3">
      <div className="flex items-center gap-2 text-sm text-pastel-700">
        <Icon
          size={18}
          weight={isComplete ? 'fill' : 'regular'}
          className={isComplete ? 'text-pastel-600' : undefined}
        />
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <button
          type="button"
          onClick={() =>
            isConfirming
              ? void setOffline(playlist.id, false)
              : setIsConfirming(true)
          }
          onBlur={() => setIsConfirming(false)}
          className="shrink-0 text-xs text-accent-pink-text"
        >
          {isConfirming ? 'Confirmar?' : 'Remover'}
        </button>
      </div>
      {isComplete ? null : (
        <div className="h-1 overflow-hidden rounded-full bg-pastel-200">
          <div
            className="h-full bg-pastel-600 transition-[width]"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}
    </div>
  )
}
