import {
  ClipboardText,
  Copy,
  Export,
  MusicNotes,
  PlusCircle,
} from 'phosphor-react'
import { type FormEvent, useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ApiRequestError,
  createApiClient,
  guessDeviceName,
  normalizeApiUrl,
} from '../api'
import { isStandalone, parsePairingCode, shouldInstallFirst } from '../platform'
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
// sozinho (no iPhone, no app instalado a partir dele: ver public/_worker.js). Sem o
// link, a pessoa digita o código mostrado no desktop.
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
  // QR aberto numa aba do Safari no iPhone: o app da Tela de Início não
  // enxerga o que fica no Safari, então o código (de uso único) não é gasto
  // aqui; a pessoa instala e digita no app. Dá pra seguir no navegador mesmo
  const [installFirst, setInstallFirst] = useState(
    () => linkCode !== null && shouldInstallFirst(),
  )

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
      // O ícone da Tela de Início guarda o link do QR pra sempre: depois de
      // desconectar, o código dele já não vale, e a pessoa digita outro
      if (rawCode === linkCode) {
        setCode('')
      }
      setIsSubmitting(false)
    }
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda uma vez com o link do QR (autoClaimed segura repetições)
  useEffect(() => {
    if (
      linkApi &&
      linkCode &&
      !session &&
      !installFirst &&
      !autoClaimed.current
    ) {
      autoClaimed.current = true
      void claim(linkApi, linkCode)
    }
  }, [linkApi, linkCode, session, installFirst])

  // No app instalado pelo QR, o ícone sempre abre em /pair?code=…: já
  // conectado, vai direto pra biblioteca
  if (session && (!linkCode || isStandalone())) {
    return <Navigate to="/" replace />
  }

  if (installFirst && linkCode) {
    return (
      <InstallFirst
        code={linkCode}
        onUseBrowser={() => setInstallFirst(false)}
      />
    )
  }

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault()
    void claim(apiUrl, code)
  }

  // Código copiado na página do QR: cola e já conecta
  const handlePaste = async () => {
    const text = await navigator.clipboard.readText().catch(() => null)
    // null: a pessoa não deixou colar
    if (text === null) return
    const pasted = parsePairingCode(text)
    if (!pasted) {
      setError('O que está copiado não é um código do Pastel.')
      return
    }
    setCode(pasted)
    void claim(apiUrl, pasted)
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
        {'clipboard' in navigator ? (
          <button
            type="button"
            onClick={() => void handlePaste()}
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-pastel-200 px-4 py-3 font-medium disabled:opacity-50"
          >
            <ClipboardText size={20} />
            Colar código
          </button>
        ) : null}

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

      <p className="text-center text-[11px] text-pastel-400">
        Versão de {__APP_BUILD__}
      </p>
    </main>
  )
}

// "K7MP2XQA" → "K7MP 2XQA"
const formatCode = (code: string) => {
  const clean = code.replace(/\s+/g, '').toUpperCase()
  return `${clean.slice(0, 4)} ${clean.slice(4)}`
}

function InstallFirst({
  code,
  onUseBrowser,
}: {
  code: string
  onUseBrowser: () => void
}) {
  const [copied, setCopied] = useState(false)
  const steps = [
    {
      icon: <Export size={20} />,
      text: 'Toque em Compartilhar, na barra do Safari',
    },
    {
      icon: <PlusCircle size={20} />,
      text: 'Escolha “Adicionar à Tela de Início”',
    },
    {
      icon: <MusicNotes size={20} weight="fill" />,
      text: 'Abra o Pastel pelo ícone novo: ele se conecta sozinho',
    },
  ]

  return (
    <main className="mx-auto flex min-h-full max-w-sm flex-col justify-center gap-8 px-6 py-[max(2rem,env(safe-area-inset-top))]">
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">Instale o Pastel primeiro</h1>
        <p className="text-sm text-pastel-700">
          No iPhone, o app da Tela de Início não enxerga o que fica no Safari. E
          é por ele que a música continua com a tela bloqueada.
        </p>
      </div>

      <ol className="space-y-3">
        {steps.map((step, index) => (
          <li
            key={step.text}
            className="flex items-center gap-3 rounded-xl bg-pastel-100 px-4 py-3 text-sm"
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-pastel-200 text-pastel-700">
              {step.icon}
            </span>
            <span>
              <span className="font-medium">{index + 1}.</span> {step.text}
            </span>
          </li>
        ))}
      </ol>

      <div className="space-y-1 text-center">
        <p className="text-xs text-pastel-500">
          Se ele pedir um código, é este
        </p>
        <p className="font-mono text-3xl tracking-[0.25em]">
          {formatCode(code)}
        </p>
        <p className="text-xs text-pastel-400">
          Vale por 10 minutos depois de gerado
        </p>
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard
              .writeText(formatCode(code))
              .then(() => setCopied(true))
              .catch(() => {})
          }
          className="mt-3 inline-flex items-center gap-2 rounded-xl bg-pastel-200 px-4 py-2 text-sm font-medium"
        >
          <Copy size={18} />
          {copied ? 'Copiado' : 'Copiar código'}
        </button>
      </div>

      <button
        type="button"
        onClick={onUseBrowser}
        className="text-sm text-pastel-500 underline-offset-4 hover:underline"
      >
        Prefiro usar aqui no navegador
      </button>
    </main>
  )
}
