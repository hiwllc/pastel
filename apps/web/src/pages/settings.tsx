import { CaretLeft } from 'phosphor-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useDownloads } from '../downloads-context'
import { useLibrary } from '../library-context'
import { useSession } from '../session-context'
import { formatBytes } from '../utils'

function formatTime(timestamp: number | null) {
  return timestamp === null
    ? 'ainda não'
    : new Date(timestamp).toLocaleTimeString('pt-BR', {
        hour: '2-digit',
        minute: '2-digit',
      })
}

export function SettingsPage() {
  const { session, signOut } = useSession()
  const { sync, isSyncing, lastSyncedAt, tracks, playlists } = useLibrary()
  const [isConfirming, setIsConfirming] = useState(false)

  return (
    <div className="space-y-6 px-2">
      <Link
        to="/"
        className="-ml-1 inline-flex items-center gap-1 text-sm text-pastel-500"
      >
        <CaretLeft size={16} /> Voltar
      </Link>
      <h2 className="text-2xl font-semibold">Ajustes</h2>

      <section className="space-y-1 rounded-xl bg-pastel-100 p-4 text-sm">
        <p className="font-medium">Conectado como “{session?.deviceName}”</p>
        <p className="truncate text-xs text-pastel-400">{session?.apiUrl}</p>
      </section>

      <section className="space-y-3">
        <p className="text-sm text-pastel-500">
          {tracks.length} {tracks.length === 1 ? 'música' : 'músicas'} e{' '}
          {playlists.length} {playlists.length === 1 ? 'playlist' : 'playlists'}{' '}
          · última sincronização {formatTime(lastSyncedAt)}
        </p>
        <button
          type="button"
          onClick={() => void sync()}
          disabled={isSyncing}
          className="w-full rounded-xl bg-pastel-200 px-4 py-3 text-sm font-medium text-pastel-700 disabled:opacity-50"
        >
          {isSyncing ? 'Sincronizando…' : 'Sincronizar agora'}
        </button>
      </section>

      <StorageSection />

      <button
        type="button"
        onClick={() => (isConfirming ? signOut() : setIsConfirming(true))}
        onBlur={() => setIsConfirming(false)}
        className="w-full rounded-xl px-4 py-3 text-sm text-accent-pink-text"
      >
        {isConfirming
          ? 'Confirmar? Vai precisar parear de novo'
          : 'Desconectar este celular'}
      </button>

      <p className="text-center text-[11px] text-pastel-400">
        Versão de {__APP_BUILD__}
      </p>
    </div>
  )
}

// Quanto os downloads ocupam e o espaço livre que o navegador reporta
function StorageSection() {
  const { totalBytes, state, clearAll } = useDownloads()
  const [estimate, setEstimate] = useState<{
    usage: number
    quota: number
  } | null>(null)
  const [isConfirming, setIsConfirming] = useState(false)
  const count = state.downloaded.size

  useEffect(() => {
    void navigator.storage
      ?.estimate?.()
      .then((value) =>
        setEstimate({ usage: value.usage ?? 0, quota: value.quota ?? 0 }),
      )
      .catch(() => {})
  }, [])

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-medium">Downloads</h3>
      <p className="text-sm text-pastel-500">
        {count === 0
          ? 'Nenhuma música baixada. Abra uma playlist e toque em “Baixar pra ouvir offline”.'
          : `${count} ${count === 1 ? 'música' : 'músicas'} · ${formatBytes(totalBytes)}`}
        {estimate && estimate.quota > 0
          ? ` · ${formatBytes(Math.max(0, estimate.quota - estimate.usage))} livres pro app`
          : null}
      </p>
      {count > 0 ? (
        <button
          type="button"
          onClick={() =>
            isConfirming ? void clearAll() : setIsConfirming(true)
          }
          onBlur={() => setIsConfirming(false)}
          className="w-full rounded-xl bg-pastel-200 px-4 py-3 text-sm text-pastel-700"
        >
          {isConfirming
            ? 'Confirmar? Vai precisar baixar de novo'
            : 'Apagar downloads'}
        </button>
      ) : null}
    </section>
  )
}
