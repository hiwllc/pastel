import { CaretLeft } from 'phosphor-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useLibrary } from '../library-context'
import { useSession } from '../session-context'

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
