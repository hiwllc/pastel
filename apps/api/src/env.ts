export type Bindings = {
  DB: D1Database
  MEDIA: R2Bucket
  STORAGE_MODE: 'r2' | 'local'
  R2_BUCKET_NAME: string
  ALLOWED_ORIGINS: string
  // Endereço do app do celular (apps/web); monta o link do QR de pareamento.
  // Vazio = o desktop mostra só o código de 6 dígitos
  WEB_APP_URL?: string
  BOOTSTRAP_TOKEN?: string
  R2_ACCOUNT_ID?: string
  R2_ACCESS_KEY_ID?: string
  R2_SECRET_ACCESS_KEY?: string
  LOCAL_SIGNING_SECRET?: string
}

// Preenchido pelo middleware de autenticação
export type Variables = {
  userId: string
  deviceId: string
}

export type AppEnv = {
  Bindings: Bindings
  Variables: Variables
}
