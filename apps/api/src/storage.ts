import type { SignedUrl, UploadKind } from '@pastel/shared'
import { AwsClient } from 'aws4fetch'
import { hmacHex } from './crypto'
import type { Bindings } from './env'

export type Signer = {
  signGet: (key: string, expiresInSeconds: number) => Promise<SignedUrl>
  signPut: (
    key: string,
    contentType: string,
    expiresInSeconds: number,
  ) => Promise<SignedUrl>
}

const EXTENSIONS: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/aac': 'm4a',
  'audio/mpeg': 'mp3',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

// Um prefixo por usuário: isola os arquivos de cada conta e permite apagar
// tudo de alguém com um único prefixo
export function objectKey(
  userId: string,
  trackId: string,
  kind: UploadKind,
  contentType: string,
): string {
  const folder = kind === 'audio' ? 'tracks' : 'covers'
  return `users/${userId}/${folder}/${trackId}.${EXTENSIONS[contentType] ?? 'bin'}`
}

// Produção: URL pré-assinada (SigV4) direto no endpoint S3 do R2. O áudio
// nunca passa pelo Worker, o que mantém CPU e requisições no plano gratuito
// e evita o limite de 100 MB por requisição do Worker.
export function createR2Signer(env: Bindings, now: () => number): Signer {
  const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY } = env

  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY) {
    throw new Error(
      'R2_ACCOUNT_ID, R2_ACCESS_KEY_ID e R2_SECRET_ACCESS_KEY são obrigatórios com STORAGE_MODE=r2',
    )
  }

  const client = new AwsClient({
    accessKeyId: R2_ACCESS_KEY_ID,
    secretAccessKey: R2_SECRET_ACCESS_KEY,
    service: 's3',
    region: 'auto',
  })

  async function sign(
    method: 'GET' | 'PUT',
    key: string,
    expiresInSeconds: number,
    headers: Record<string, string>,
  ): Promise<SignedUrl> {
    const url = new URL(
      `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com/${env.R2_BUCKET_NAME}/${key}`,
    )
    url.searchParams.set('X-Amz-Expires', String(expiresInSeconds))
    // allHeaders: por padrão o aws4fetch deixa content-type fora da assinatura,
    // e aí a URL de upload aceitaria qualquer tipo de arquivo
    const signed = await client.sign(new Request(url, { method, headers }), {
      aws: { signQuery: true, allHeaders: true },
    })

    return {
      url: signed.url,
      method,
      expiresAt: now() + expiresInSeconds * 1000,
      headers,
    }
  }

  return {
    signGet: (key, expires) => sign('GET', key, expires, {}),
    // Content-Type entra na assinatura: o upload só passa com o tipo combinado
    signPut: (key, contentType, expires) =>
      sign('PUT', key, expires, { 'content-type': contentType }),
  }
}

// Desenvolvimento: URLs pro próprio Worker (/dev-storage/...), assinadas com
// HMAC e servidas pelo binding MEDIA, que o `wrangler dev` simula em disco
export function createLocalSigner(
  env: Bindings,
  origin: string,
  now: () => number,
): Signer {
  const secret = env.LOCAL_SIGNING_SECRET

  if (!secret) {
    throw new Error('LOCAL_SIGNING_SECRET é obrigatório com STORAGE_MODE=local')
  }

  // Arrow function (não `function`): uma declaração é içada e perde a
  // garantia de que `secret` não é undefined
  const sign = async (
    method: 'GET' | 'PUT',
    key: string,
    expiresInSeconds: number,
    headers: Record<string, string>,
  ): Promise<SignedUrl> => {
    const expiresAt = now() + expiresInSeconds * 1000
    const url = new URL(`/dev-storage/${key}`, origin)
    url.searchParams.set('method', method)
    url.searchParams.set('expires', String(expiresAt))
    url.searchParams.set(
      'signature',
      await hmacHex(secret, `${method}:${key}:${expiresAt}`),
    )

    return { url: url.toString(), method, expiresAt, headers }
  }

  return {
    signGet: (key, expires) => sign('GET', key, expires, {}),
    signPut: (key, contentType, expires) =>
      sign('PUT', key, expires, { 'content-type': contentType }),
  }
}

export async function verifyLocalSignature(
  secret: string,
  method: string,
  key: string,
  expiresAt: number,
  signature: string,
  now: number,
): Promise<boolean> {
  if (!Number.isFinite(expiresAt) || expiresAt < now) {
    return false
  }

  return (await hmacHex(secret, `${method}:${key}:${expiresAt}`)) === signature
}
