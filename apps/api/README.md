# Pastel API

API do Pastel na nuvem: Cloudflare Workers + [Hono](https://hono.dev) + D1 + R2. Guarda os metadados da biblioteca e gera URLs assinadas pro áudio, que fica num bucket R2 **privado**. O áudio vai direto entre o app e o R2, sem passar pelo Worker.

## Rodar localmente (sem conta na Cloudflare)

```bash
cp .dev.vars.example .dev.vars        # já vem com STORAGE_MODE=local
pnpm db:migrate:local                 # cria o D1 local
pnpm dev                              # http://localhost:8787
```

Com `STORAGE_MODE=local`, as URLs "assinadas" apontam pro próprio Worker (`/dev-storage/...`) e o `wrangler dev` simula o R2 em disco. Dá pra testar o fluxo inteiro sem credenciais.

## Colocar no ar

1. **Login:** `npx wrangler login`
2. **Banco:** `npx wrangler d1 create pastel` e copie o `database_id` que ele devolver pro `wrangler.jsonc`.
3. **Bucket:** `npx wrangler r2 bucket create pastel-media`. Deixe **sem** acesso público.
4. **CORS do bucket** (o app do celular baixa o áudio direto do R2 pra ouvir offline; tocar com `<audio>` não precisa de CORS, mas o `fetch()` do download precisa. O desktop envia pelo processo main, que não passa por CORS): no painel, em R2 → `pastel-media` → Settings → CORS policy:
   ```json
   [{ "AllowedOrigins": ["http://localhost:5180", "https://pastel-app.pages.dev"], "AllowedMethods": ["GET", "HEAD"], "AllowedHeaders": ["*"], "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges", "ETag"], "MaxAgeSeconds": 3600 }]
   ```
5. **Token do R2:** R2 → Manage API tokens → Create API token, com permissão **Object Read & Write** só no bucket `pastel-media`. Guarde o Access Key ID e o Secret.
6. **Secrets do Worker:**
   ```bash
   npx wrangler secret put BOOTSTRAP_TOKEN        # openssl rand -base64 32
   npx wrangler secret put R2_ACCOUNT_ID          # aparece na página do R2
   npx wrangler secret put R2_ACCESS_KEY_ID
   npx wrangler secret put R2_SECRET_ACCESS_KEY
   ```
7. **Migração e deploy:** `pnpm db:migrate:remote && pnpm deploy`
8. **Teste de fumaça** contra o R2 de verdade (cria e apaga uma faixa e um dispositivo temporários):
   ```bash
   API_URL=https://pastel-api.SEU-SUBDOMINIO.workers.dev BOOTSTRAP_TOKEN=... ./scripts/smoke-test.sh
   ```

Todos os comandos `wrangler` rodam **de dentro de `apps/api`**: é lá que fica o `wrangler.jsonc` com o nome do Worker. Da raiz do monorepo ele falha com "Required Worker name missing". Na primeira vez, o `wrangler secret put` pergunta se pode criar o Worker `pastel-api`: pode, e o `pnpm deploy` depois usa o mesmo Worker.

## Fluxo da API

Todas as rotas `/v1/*` exigem `Authorization: Bearer <token do dispositivo>`, menos o bootstrap e o resgate do código de pareamento.

| Passo | Rota |
| --- | --- |
| Primeiro dispositivo (com o `BOOTSTRAP_TOKEN`) | `POST /v1/auth/bootstrap` `{ deviceName }` |
| Gerar código de pareamento (10 min, uso único) | `POST /v1/pairing-codes` |
| Novo dispositivo troca o código por um token | `POST /v1/pairing-codes/claim` `{ code, deviceName }` |
| Listar e revogar dispositivos | `GET /v1/devices`, `DELETE /v1/devices/:id` |
| Criar ou atualizar a faixa (id = SHA-256 do original) | `PUT /v1/tracks/:id` |
| Pedir URL de upload (áudio ou capa) | `POST /v1/tracks/:id/uploads` `{ kind, contentType, sizeBytes }` |
| Enviar o arquivo | `PUT` na URL devolvida, com os `headers` devolvidos |
| Confirmar que o arquivo chegou | `POST /v1/tracks/:id/uploads/complete` `{ kind, key }` |
| URL pra tocar (6 h) / capa (24 h) | `GET /v1/tracks/:id/stream`, `GET /v1/tracks/:id/cover` |
| Listar / sincronizar | `GET /v1/tracks`, `GET /v1/tracks?updatedSince=<serverTime anterior>` |
| Remover (apaga os arquivos do R2) | `DELETE /v1/tracks/:id` |
| Criar ou substituir a playlist inteira (id = UUID do cliente) | `PUT /v1/playlists/:id` `{ name, trackIds }` |
| Ler uma playlist | `GET /v1/playlists/:id` |
| Listar / sincronizar | `GET /v1/playlists`, `GET /v1/playlists?updatedSince=<serverTime anterior>` |
| Remover (as faixas continuam) | `DELETE /v1/playlists/:id` |

Os tipos de entrada e saída estão em [`packages/shared`](../../packages/shared/src/api.ts).
