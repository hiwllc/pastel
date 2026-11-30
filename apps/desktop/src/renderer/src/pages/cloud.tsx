import { ConnectPhone } from '@renderer/components/connect-phone'
import { Header } from '@renderer/components/header'
import { CloudCheck } from 'phosphor-react'
import { type FormEvent, useState } from 'react'
import { cn } from '../../../shared/utils'
import { useCloud } from '../cloud-context'

type Mode = 'pairing' | 'bootstrap'

const inputClass =
  'w-full rounded-md bg-pastel-200/60 px-3 py-2 text-sm text-pastel-800 placeholder:text-pastel-400 outline-none focus:ring-2 focus:ring-pastel-300'
const buttonClass =
  'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition-colors disabled:opacity-50'

export function CloudPage() {
  const { connection, isLoading, statuses, connect, disconnect } = useCloud()
  const [mode, setMode] = useState<Mode>('pairing')
  const [apiUrl, setApiUrl] = useState('')
  const [deviceName, setDeviceName] = useState('Pastelplay')
  const [secret, setSecret] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isConfirmingDisconnect, setIsConfirmingDisconnect] = useState(false)

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setIsSubmitting(true)
    setError(null)

    const base = { apiUrl, deviceName }
    const message = await connect(
      mode === 'bootstrap'
        ? { ...base, mode, bootstrapToken: secret }
        : { ...base, mode, pairingCode: secret },
    )

    setIsSubmitting(false)
    if (message) {
      setError(message)
    } else {
      setSecret('')
    }
  }

  const counts = { synced: 0, pending: 0, error: 0 }
  for (const status of statuses.values()) {
    if (status.status === 'synced') counts.synced += 1
    else if (status.status === 'error') counts.error += 1
    else counts.pending += 1
  }

  return (
    <>
      <Header title="Nuvem" />

      <div className="px-4 sm:px-6 md:px-10 pb-10 max-w-lg space-y-6">
        {isLoading ? (
          <p className="text-sm text-pastel-400">Carregando...</p>
        ) : connection ? (
          <section className="space-y-4">
            <div className="flex items-start gap-3 rounded-xl bg-pastel-200/60 p-4">
              <CloudCheck
                size={20}
                className="mt-0.5 shrink-0 text-pastel-700"
              />
              <div className="min-w-0 space-y-1 text-sm">
                <p className="font-medium text-pastel-800">
                  Conectado como “{connection.deviceName}”
                </p>
                <p className="truncate text-xs text-pastel-500">
                  {connection.apiUrl}
                </p>
              </div>
            </div>

            <p className="text-sm text-pastel-500">
              {counts.synced}{' '}
              {counts.synced === 1 ? 'música na nuvem' : 'músicas na nuvem'}
              {counts.pending > 0 ? ` · ${counts.pending} enviando` : null}
              {counts.error > 0 ? ` · ${counts.error} com erro` : null}
            </p>
            <p className="text-xs text-pastel-400">
              Pra enviar uma música, abra o menu “⋯” dela e escolha “Enviar pra
              nuvem”.
            </p>

            <ConnectPhone />

            <button
              type="button"
              onClick={() => {
                if (!isConfirmingDisconnect) {
                  setIsConfirmingDisconnect(true)
                  return
                }
                setIsConfirmingDisconnect(false)
                void disconnect()
              }}
              onBlur={() => setIsConfirmingDisconnect(false)}
              className={cn(
                buttonClass,
                'bg-pastel-300/20 text-accent-pink-text hover:bg-pastel-300',
              )}
            >
              {isConfirmingDisconnect
                ? 'Confirmar desconexão?'
                : 'Desconectar este computador'}
            </button>
          </section>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <p className="text-sm text-pastel-500">
              Conecte o Pastelplay à sua API pra escolher quais músicas e
              playlists ficam disponíveis no celular.
            </p>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-pastel-600">
                URL da API
              </span>
              <input
                className={inputClass}
                value={apiUrl}
                onChange={(event) => setApiUrl(event.target.value)}
                placeholder="pastel-api.seu-usuario.workers.dev"
                required
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-pastel-600">
                Nome deste computador
              </span>
              <input
                className={inputClass}
                value={deviceName}
                onChange={(event) => setDeviceName(event.target.value)}
              />
            </label>

            <div className="flex gap-1 rounded-md bg-pastel-200/60 p-1 text-xs">
              {(
                [
                  ['pairing', 'Código de pareamento'],
                  ['bootstrap', 'Primeiro acesso (token)'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => {
                    setMode(value)
                    setSecret('')
                    setError(null)
                  }}
                  className={cn(
                    'flex-1 rounded px-2 py-1.5 text-pastel-500 transition-colors',
                    {
                      'bg-pastel-50 text-pastel-800': mode === value,
                    },
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-pastel-600">
                {mode === 'pairing'
                  ? 'Código de pareamento'
                  : 'BOOTSTRAP_TOKEN da API'}
              </span>
              <input
                className={inputClass}
                type={mode === 'pairing' ? 'text' : 'password'}
                autoCapitalize={mode === 'pairing' ? 'characters' : undefined}
                value={secret}
                onChange={(event) => setSecret(event.target.value)}
                autoComplete="off"
                required
              />
              <span className="block text-xs text-pastel-400">
                {mode === 'pairing'
                  ? '8 letras e números, gerado em Nuvem → Conectar celular num computador já conectado. Vale por 10 minutos.'
                  : 'Use só na primeira conexão. O token fica fora deste app depois disso.'}
              </span>
            </label>

            {error ? (
              <p className="text-sm text-accent-pink-text">{error}</p>
            ) : null}

            <button
              type="submit"
              disabled={isSubmitting}
              className={cn(
                buttonClass,
                'w-full bg-pastel-900 text-pastel-50 hover:bg-pastel-800',
              )}
            >
              {isSubmitting ? 'Conectando...' : 'Conectar'}
            </button>
          </form>
        )}
      </div>
    </>
  )
}
