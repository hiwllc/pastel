# Pastel no celular (`apps/web`)

App web instalável (PWA) que toca no celular as músicas e playlists que o Pastelplay enviou pra nuvem. Funciona sem o Mac ligado.

## Rodar localmente

```bash
pnpm --filter @pastel/api dev      # API em http://localhost:8787 (outro terminal)
pnpm dev:web                       # app em http://localhost:5180
```

Pra testar no celular na mesma rede Wi-Fi, abra `http://<ip do Mac>:5180`. Tocar com a tela bloqueada e instalar na tela inicial só funcionam com https, então pra isso use o deploy.

## Deploy (Cloudflare Pages, de graça)

```bash
cd apps/web
pnpm build                                              # usa a API do .env.production (troque pela sua num fork)
npx wrangler pages deploy dist --project-name pastel-app
```

Na primeira vez o wrangler pergunta se pode criar o projeto, e o app fica em `https://pastel-app.pages.dev` (ou outro nome, se esse já existir: use o que ele mostrar). Depois, em `apps/api/wrangler.jsonc`:

```jsonc
"ALLOWED_ORIGINS": "http://localhost:5180,https://pastel-app.pages.dev",
"WEB_APP_URL": "https://pastel-app.pages.dev"
```

e `npx wrangler deploy` em `apps/api`. A partir daí o botão **Conectar celular** do Pastelplay mostra o QR Code.

## Usar

1. No Pastelplay: **Nuvem → Conectar celular**.
2. No celular: aponte a câmera pro QR Code. O app abre e conecta sozinho.
3. Instale na tela inicial: no iPhone, Compartilhar → Adicionar à Tela de Início; no Android, menu → Instalar app.
