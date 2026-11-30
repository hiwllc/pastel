import QRCode from 'qrcode'
import { useMemo } from 'react'

const QUIET_ZONE = 2

// QR Code desenhado como SVG a partir da matriz do `qrcode`: sem innerHTML nem
// data: URL (o CSP do renderer não libera data: em img). Cores fixas, escuro
// sobre branco nos dois temas: leitor de QR lida mal com cores invertidas
export function QrCodeImage({
  value,
  size = 200,
  label,
}: {
  value: string
  size?: number
  label: string
}) {
  const { path, dimension } = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' })
    const count = qr.modules.size
    let d = ''
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.modules.get(row, col)) {
          d += `M${col + QUIET_ZONE} ${row + QUIET_ZONE}h1v1h-1z`
        }
      }
    }
    return { path: d, dimension: count + QUIET_ZONE * 2 }
  }, [value])

  return (
    <svg
      viewBox={`0 0 ${dimension} ${dimension}`}
      width={size}
      height={size}
      shapeRendering="crispEdges"
      role="img"
      aria-label={label}
      className="rounded-lg"
    >
      <rect width={dimension} height={dimension} fill="#ffffff" />
      <path d={path} fill="#2a1a3d" />
    </svg>
  )
}
