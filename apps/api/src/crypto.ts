const encoder = new TextEncoder()

function toHex(buffer: ArrayBuffer): string {
  return [...new Uint8Array(buffer)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = ''
  for (const byte of bytes) {
    binary += String.fromCharCode(byte)
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function sha256Hex(value: string): Promise<string> {
  return toHex(await crypto.subtle.digest('SHA-256', encoder.encode(value)))
}

// 32 bytes aleatórios: o token de um dispositivo
export function generateToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)))
}

// Sem 0/O/1/I/L pra ninguém errar digitando o código de pareamento
const PAIRING_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'

export function generatePairingCode(length = 8): string {
  const bytes = crypto.getRandomValues(new Uint8Array(length))
  return [...bytes]
    .map((byte) => PAIRING_ALPHABET[byte % PAIRING_ALPHABET.length])
    .join('')
}

export function normalizePairingCode(code: string): string {
  return code.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

// Comparação em tempo constante (evita descobrir o segredo pelo tempo de resposta)
export async function safeEqual(a: string, b: string): Promise<boolean> {
  const [hashA, hashB] = await Promise.all([sha256Hex(a), sha256Hex(b)])
  let diff = 0
  for (let index = 0; index < hashA.length; index += 1) {
    diff |= hashA.charCodeAt(index) ^ hashB.charCodeAt(index)
  }
  return diff === 0
}

export async function hmacHex(secret: string, value: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  return toHex(await crypto.subtle.sign('HMAC', key, encoder.encode(value)))
}
