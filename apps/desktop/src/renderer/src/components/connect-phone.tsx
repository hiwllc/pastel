import { DeviceMobile } from 'phosphor-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { CloudDevice, CloudPairingCodeResult } from '../../../shared/cloud'
import { cn } from '../../../shared/utils'
import { QrCodeImage } from './qr-code'

const buttonClass =
  'flex items-center justify-center gap-2 rounded-md px-3 py-2 text-sm transition-colors disabled:opacity-50'

// "K7MP2XQA" → "K7MP 2XQA" (o celular aceita com ou sem espaço)
const formatCode = (code: string) => `${code.slice(0, 4)} ${code.slice(4)}`

function formatRemaining(ms: number) {
  const total = Math.max(0, Math.ceil(ms / 1000))
  return `${Math.floor(total / 60)}:${(total % 60).toString().padStart(2, '0')}`
}

function formatDate(timestamp: number | null) {
  return timestamp === null
    ? 'nunca'
    : new Date(timestamp).toLocaleDateString('pt-BR', {
        day: '2-digit',
        month: 'short',
      })
}

// Conectar o celular (QR + código, válido 10 min, uso único) e lista dos
// aparelhos conectados, com desconectar pra um celular perdido
export function ConnectPhone() {
  const [pairing, setPairing] = useState<CloudPairingCodeResult | null>(null)
  const [now, setNow] = useState(Date.now())
  const [devices, setDevices] = useState<Array<CloudDevice>>([])
  const [justConnected, setJustConnected] = useState<string | null>(null)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [isGenerating, setIsGenerating] = useState(false)
  const knownIds = useRef<Set<string> | null>(null)

  const loadDevices = useCallback(async () => {
    try {
      const list = await window.api.cloud.listDevices()
      setDevices(list)
      return list
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    void loadDevices()
  }, [loadDevices])

  const generate = async () => {
    setIsGenerating(true)
    setJustConnected(null)
    const list = await loadDevices()
    knownIds.current = new Set((list ?? devices).map((device) => device.id))
    setPairing(await window.api.cloud.createPairingCode())
    setIsGenerating(false)
  }

  const isOpen = pairing?.ok === true
  const expiresAt = pairing?.ok ? pairing.expiresAt : 0

  // Com o código na tela: relógio da validade + procura o aparelho novo a cada
  // 3 s, pra fechar sozinho quando o celular conectar
  useEffect(() => {
    if (!isOpen) {
      return
    }
    const tick = setInterval(() => setNow(Date.now()), 1000)
    const poll = setInterval(async () => {
      const list = await loadDevices()
      const fresh = list?.find((device) => !knownIds.current?.has(device.id))
      if (fresh) {
        setJustConnected(fresh.name)
        setPairing(null)
      }
    }, 3000)
    return () => {
      clearInterval(tick)
      clearInterval(poll)
    }
  }, [isOpen, loadDevices])

  const isExpired = isOpen && now >= expiresAt

  const revoke = async (deviceId: string) => {
    setConfirmingId(null)
    await window.api.cloud.revokeDevice(deviceId)
    await loadDevices()
  }

  return (
    <section className="space-y-4">
      <h3 className="text-sm font-medium text-pastel-800">Aparelhos</h3>

      {pairing?.ok ? (
        <div className="flex flex-col items-center gap-4 rounded-xl bg-pastel-200/60 p-5 text-center">
          {isExpired ? (
            <p className="text-sm text-pastel-600">O código expirou.</p>
          ) : (
            <>
              {pairing.pairUrl ? (
                <QrCodeImage
                  value={pairing.pairUrl}
                  label="QR Code pra conectar o celular"
                />
              ) : null}
              <div className="space-y-1">
                <p className="text-xs text-pastel-500">
                  {pairing.pairUrl
                    ? 'Aponte a câmera do celular pro QR, ou digite no app:'
                    : 'Digite este código no app do celular:'}
                </p>
                <p className="font-mono text-2xl tracking-[0.25em] text-pastel-900">
                  {formatCode(pairing.code)}
                </p>
                <p className="text-xs text-pastel-400">
                  Vale por {formatRemaining(expiresAt - now)} e uma vez só
                </p>
              </div>
            </>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void generate()}
              className={cn(
                buttonClass,
                'bg-pastel-300/40 text-pastel-700 hover:bg-pastel-300',
              )}
            >
              Gerar outro código
            </button>
            <button
              type="button"
              onClick={() => setPairing(null)}
              className={cn(
                buttonClass,
                'text-pastel-500 hover:bg-pastel-300/40',
              )}
            >
              Fechar
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => void generate()}
          disabled={isGenerating}
          className={cn(
            buttonClass,
            'w-full bg-pastel-900 text-pastel-50 hover:bg-pastel-800',
          )}
        >
          <DeviceMobile size={16} />
          {isGenerating ? 'Gerando código...' : 'Conectar celular'}
        </button>
      )}

      {pairing && !pairing.ok ? (
        <p className="text-sm text-accent-pink-text">{pairing.error}</p>
      ) : null}
      {justConnected ? (
        <p className="text-sm text-pastel-700">“{justConnected}” conectado.</p>
      ) : null}

      <ul className="divide-y divide-pastel-200 rounded-xl bg-pastel-100">
        {devices.map((device) => (
          <li
            key={device.id}
            className="flex items-center gap-3 px-4 py-3 text-sm"
          >
            <div className="min-w-0 flex-1">
              <p className="truncate text-pastel-800">
                {device.name}
                {device.current ? (
                  <span className="text-pastel-400"> · este computador</span>
                ) : null}
              </p>
              <p className="text-xs text-pastel-400">
                Conectado em {formatDate(device.createdAt)} · visto{' '}
                {formatDate(device.lastSeenAt)}
              </p>
            </div>
            {device.current ? null : (
              <button
                type="button"
                onClick={() =>
                  confirmingId === device.id
                    ? void revoke(device.id)
                    : setConfirmingId(device.id)
                }
                onBlur={() => setConfirmingId(null)}
                className="shrink-0 text-xs text-accent-pink-text hover:underline"
              >
                {confirmingId === device.id ? 'Confirmar?' : 'Desconectar'}
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
