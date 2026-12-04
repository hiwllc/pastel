# Pastel

Player de música local que também toca no celular, sem depender do computador ligado. Conheça e baixe em [pastel-play.pages.dev](https://pastel-play.pages.dev).

O **Pastelplay** (desktop) organiza e toca a sua biblioteca de arquivos (MP3, WAV, FLAC, AIFF). Você escolhe quais músicas e playlists vão pra nuvem. Elas são comprimidas (AAC 192 kbps) e enviadas pra uma conta da Cloudflare **sua**. O **app do celular** é um app web instalável (PWA) que toca essas músicas, inclusive com a tela bloqueada e sem internet. Não precisa de App Store.

| Pasta | O que é |
| --- | --- |
| [`apps/desktop`](apps/desktop) | Pastelplay, o player de música local (Electron) |
| [`apps/api`](apps/api) | API na nuvem (Cloudflare Workers + D1 + R2) |
| [`apps/web`](apps/web) | App do celular (PWA): toca o que o Pastelplay enviou pra nuvem |
| [`packages/shared`](packages/shared) | Contrato da API, usado pelos três acima |
| [`apps/radio`](apps/radio) | Pastel Radio, rádio pessoal pelo navegador (Express, à parte) |
| [`spikes/pwa-audio`](spikes/pwa-audio) | Protótipo que validou o áudio no iPhone |

```
 Pastelplay (desktop)                Cloudflare (sua conta)               Celular
 ───────────────────                 ──────────────────────               ───────
 biblioteca local ── envia ──▶  API (Workers) ── metadados ──▶ D1     ◀── app web (Pages)
 "Enviar pra nuvem"              │                                        toca por URL
 "Sincronizar playlist"          └── URLs assinadas ──▶ R2 (áudio) ◀───── assinada ou
 "Conectar celular" (QR)                                                  arquivo baixado
```

## Rodar localmente

Pré-requisitos: **Node 22** ou mais novo e **pnpm 11** (`npm i -g pnpm`). Não precisa de conta na Cloudflare pra testar localmente.

```bash
pnpm install                     # instala o workspace inteiro (baixa o ffmpeg e o Electron)
pnpm test                        # testes de todos os pacotes
```

Pra ver tudo funcionando junto, use três terminais:

```bash
# 1. API local (simula o banco e o storage em disco)
cd apps/api
cp .dev.vars.example .dev.vars   # troque o BOOTSTRAP_TOKEN por qualquer valor
pnpm db:migrate:local
pnpm dev                         # http://localhost:8787

# 2. Desktop
pnpm dev                         # na raiz

# 3. App do celular
pnpm dev:web                     # http://localhost:5180
```

No Pastelplay, abra **Nuvem**, escolha **Primeiro acesso (token)** e conecte com `http://localhost:8787` e o `BOOTSTRAP_TOKEN` do seu `.dev.vars`. Depois use **Conectar celular** e digite o código no app web.

## Subir a sua própria versão

Tudo roda no plano gratuito da Cloudflare pra uso pessoal. Confira os limites atuais em [cloudflare.com/plans](https://www.cloudflare.com/plans/developer-platform/). A ordem importa, porque cada passo usa um endereço gerado pelo anterior.

### 1. API e storage

Siga o [passo a passo do `apps/api`](apps/api/README.md#colocar-no-ar). Em resumo, de dentro de `apps/api`:

```bash
npx wrangler login
npx wrangler d1 create pastel                  # copie o database_id pro wrangler.jsonc
npx wrangler r2 bucket create pastel-media     # bucket PRIVADO
npx wrangler secret put BOOTSTRAP_TOKEN        # gere com: openssl rand -base64 32
npx wrangler secret put R2_ACCOUNT_ID
npx wrangler secret put R2_ACCESS_KEY_ID       # token do R2 com Object Read & Write
npx wrangler secret put R2_SECRET_ACCESS_KEY
pnpm db:migrate:remote && pnpm deploy
```

Anote o endereço que o deploy mostrar (`https://pastel-api.<seu-subdominio>.workers.dev`).

### 2. App do celular

Em `apps/web/.env.production`, troque `VITE_API_URL` pelo endereço da **sua** API. Depois:

```bash
cd apps/web
pnpm build
npx wrangler pages deploy dist --project-name <nome-do-seu-app>
```

O endereço fixo é `https://<nome-do-seu-app>.pages.dev`. Os endereços com prefixo (`a1b2c3.<nome>.pages.dev`) mudam a cada deploy, não use esses.

### 3. Ligar um no outro

1. Em `apps/api/wrangler.jsonc`, coloque o endereço do app em `ALLOWED_ORIGINS` (junto com `http://localhost:5180`) e em `WEB_APP_URL`, e rode `npx wrangler deploy` de novo. Assim a API aceita o app e o QR Code aponta pra ele.
2. **CORS do bucket**, pro app conseguir baixar músicas pra ouvir offline: no painel da Cloudflare, em **R2 → pastel-media → Settings → CORS Policy**, cole a política do [README da API](apps/api/README.md#colocar-no-ar) trocando o endereço pelo do seu app.

### 4. Desktop e celular

1. Abra o Pastelplay (`pnpm dev`, ou gere o instalador com `pnpm build:mac`, `build:win` ou `build:linux`).
2. Em **Nuvem**, conecte com o endereço da sua API e o `BOOTSTRAP_TOKEN` (só nessa primeira vez).
3. Envie músicas (menu **⋯ → Enviar pra nuvem**) ou playlists inteiras (**⋯ → Sincronizar com a nuvem** na página da playlist).
4. Em **Nuvem → Conectar celular**, escaneie o QR Code. No iPhone: com a página do QR aberta, adicione o app à Tela de Início e abra pelo ícone em até 10 minutos; ele se conecta sozinho (se pedir o código, é o que aparece na página).

### Deploy automático

Com os dois secrets abaixo em **Settings → Secrets and variables → Actions**, todo push na `main` que passa nos testes aplica as migrações e publica a API e o app do celular. A landing page também é publicada, mas só neste repositório (num fork, esse passo é pulado). Sem eles, o job só avisa que pulou.

- `CLOUDFLARE_API_TOKEN`: em [dash.cloudflare.com/profile/api-tokens](https://dash.cloudflare.com/profile/api-tokens), use o modelo **Edit Cloudflare Workers** e acrescente **Account → D1 → Edit** e **Account → Cloudflare Pages → Edit**, limitado à sua conta.
- `CLOUDFLARE_ACCOUNT_ID`: aparece em `npx wrangler whoami`.

### Valores que são do dono deste repositório

Num fork, troque estes valores pelos seus:

| Arquivo | Valor |
| --- | --- |
| `apps/api/wrangler.jsonc` | `database_id`, `ALLOWED_ORIGINS`, `WEB_APP_URL` |
| `apps/web/.env.production` | `VITE_API_URL` |
| `.github/workflows/ci.yml` | `--project-name` do app do celular |
| `apps/desktop/electron-builder.yml` | `publish.owner` (pra onde as releases vão) |
| `apps/desktop/docs/index.html` | links da landing page |

Nenhum deles é segredo. Os segredos (`BOOTSTRAP_TOKEN`, chaves do R2) ficam só nos secrets do Worker e no seu `.dev.vars`, que está fora do git.

## Releases do desktop

Automatizadas com release-please e GitHub Actions: cada `feat:`/`fix:` na `main` entra numa PR de release, e o merge dela gera os instaladores de macOS, Windows e Linux numa release em rascunho. Detalhes no [`CLAUDE.md`](CLAUDE.md#release-do-app-desktop).

## Pastel Radio

O `apps/radio` usa npm e fica fora do workspace: `cd apps/radio && npm install && npm start`. Copie `playlist.example.m3u8` pra `thisishowwefeel.m3u8` e aponte pras suas músicas.

## Licença

O código é de domínio público ([Unlicense](LICENSE)): pode copiar, modificar, distribuir e vender, sem pedir nem citar ninguém.

Isso vale pro código deste repositório. As dependências têm licenças próprias, e os instaladores do desktop incluem o [ffmpeg](https://ffmpeg.org), que é GPL. O `apps/radio` é um projeto à parte, com a licença indicada no `package.json` dele (ISC).
