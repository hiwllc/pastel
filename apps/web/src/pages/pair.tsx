import { MusicNotes } from 'phosphor-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ApiRequestError,
  createApiClient,
  guessDeviceName,
  normalizeApiUrl,
} from '../api'
import { useSession } from '../session-context'

const inputClass =
  'w-full rounded-xl bg-pastel-200/70 px-4 py-3 text-base text-pastel-900 placeholder:text-pastel-400 outline-none focus:ring-2 focus:ring-pastel-300'

function describeError(error: unknown): string {
  if (error instanceof ApiRequestError) {
    if (error.status === 401) {
      return 'Código inválido ou expirado. Gere outro no Pastelplay.'
    }
    if (error.status === 0) {
      return 'Não deu pra falar com a nuvem. Confira a internet e o endereço da API.'
    }
    return error.message
  }
  return error instanceof Error ? error.message : 'Não foi possível conectar.'
}

// Pareamento: o QR do Pastelplay abre /pair?api=...&code=... e o app conecta
// sozinho. Sem o link, a pessoa digita o código mostrado no desktop.
export function PairPage() {
  const { session, signIn } = useSession()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const linkApi = params.get('api')
  const linkCode = params.get('code')

  const [apiUrl, setApiUrl] = useState(
    linkApi ?? import.meta.env.VITE_API_URL ?? '',
  )
  const [code, setCode] = useState(linkCode ?? '')
  const [error, setError] = useState<string | null>(null)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // O código é de uso único: o StrictMode monta duas vezes em dev, e a
  // segunda tentativa daria "código inválido"
  const autoClaimed = useRef(false)

  const claim = async (rawApiUrl: string, rawCode: string) => {
    setIsSubmitting(true)
    setError(null)
    try {
      const normalized = normalizeApiUrl(rawApiUrl)
      const deviceName = guessDeviceName()
      const result = await createApiClient({
        apiUrl: normalized,
      }).claimPairingCode(rawCode, deviceName)
      signIn({
        apiUrl: normalized,
        token: result.token,
        deviceId: result.device.id,
        deviceName: result.device.name,
      })
      // replace: o código (já usado) sai do histórico e da barra de endereço
      navigate('/', { replace: true })
    } catch (claimError) {
      setError(describeError(claimError))
      setIsSubmitting(false)
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez com o link do QR (autoClaimed segura repetições)
  useEffect(() => {
    if (linkApi && linkCode && !session && !autoClaimed.current) {
      autoClaimed.current = true
      void claim(linkApi, linkCode)
    }
  }, [linkApi, linkCode, session])

  if (session && !linkCode) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void claim(apiUrl, code)
  }

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-8 px-6 py-[max(2rem,env(safe-area-inset-top))]">
      <div className="space-y-3 text-center">
        <div className="mx-auto flex size-16 items-center justify-center rounded-2xl bg-pastel-900 text-pastel-50">
          <MusicNotes size={32} weight="fill" />
        </div>
        <h1 className="text-2xl font-semibold">Pastel</h1>
        <p className="text-sm text-pastel-700">
          {isSubmitting && linkCode
            ? 'Conectando…'
            : 'No Pastelplay, abra Nuvem → Conectar celular e escaneie o QR Code, ou digite o código aqui.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-pastel-700">Código</span>
          <input
            className={`${inputClass} text-center text-xl tracking-[0.3em] uppercase`}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder="XXXX XXXX"
            autoCapitalize="characters"
            autoComplete="one-time-code"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </label>

        <label className="block space-y-1.5">
          <span className="text-xs font-medium text-pastel-700">
            Endereço da API
          </span>
          <input
            className={inputClass}
            value={apiUrl}
            onChange={(event) => setApiUrl(event.target.value)}
            placeholder="pastel-api.seu-usuario.workers.dev"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </label>

        {error ? (
          <p role="alert" className="text-sm text-accent-pink-text">
            {error}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={isSubmitting}
          className="w-full rounded-xl bg-pastel-900 px-4 py-3 text-base font-medium text-pastel-50 transition-opacity disabled:opacity-50"
        >
          {isSubmitting ? 'Conectando…' : 'Conectar'}
        </button>
      </form>
    </main>
  )
}
