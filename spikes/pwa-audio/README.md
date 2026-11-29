# Spike: PWA de áudio (fase 0)

Teste descartável pra responder uma pergunta antes de escrever o app de celular do Pastel:
**uma PWA no iPhone toca com a tela bloqueada, avança de faixa sozinha e toca offline?**

Se sim, o app de celular vira uma PWA. Se não, vira um app Expo (e aí precisa da conta de desenvolvedor da Apple).
O plano completo está no doc "Pastel na nuvem — plano de arquitetura".

HTML + JS puros, sem build e sem dependências: dá pra publicar arrastando a pasta.

## 1. Comprimir 5 faixas

Escolha faixas longas (6 min ou mais) pra o teste ser realista.

```bash
./convert.sh "/Volumes/SeuHD/faixa1.aiff" "/Volumes/SeuHD/faixa2.aiff" ...
```

Usa o `afconvert` que já vem no macOS (AAC 192 kbps). Os `.m4a` saem em `./out/`.

## 2. Criar o bucket no R2

1. No painel da Cloudflare: **R2 → Create bucket** (ex.: `pastel-spike`).
2. Envie os `.m4a` de `./out/` pelo próprio painel.
3. **Settings → Public access → R2.dev subdomain → Allow**. Só pra este teste: na fase 1 o acesso vira URL assinada e o bucket volta a ser privado.
4. **Settings → CORS policy**, cole (troque o domínio do Pages depois do passo 4):

```json
[
  {
    "AllowedOrigins": ["https://pastel-pwa-spike.pages.dev", "http://localhost:3000"],
    "AllowedMethods": ["GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["Content-Length", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 3600
  }
]
```

O CORS é necessário pro botão "Baixar" (que usa `fetch`). Tocar por streaming funciona sem ele.

## 3. Criar `tracks.json`

Copie `tracks.example.json` pra `tracks.json` (que fica fora do git, por ter a URL pública do bucket) e troque os exemplos pelas suas faixas, com a URL pública de cada uma (`https://pub-xxxx.r2.dev/nome.m4a`).
`cover` é opcional (URL de uma imagem).

## 4. Publicar no Cloudflare Pages

O iPhone só trata como app instalável um site em HTTPS, por isso o Pages.

Pelo painel: **Workers & Pages → Create → Pages → Upload assets**, nome `pastel-pwa-spike`, arraste esta pasta.

Ou pelo terminal:

```bash
npx wrangler login
npx wrangler pages deploy . --project-name pastel-pwa-spike
```

Pra testar no computador antes: `npx serve .` e abra `http://localhost:3000`.

## 5. Testar no iPhone

Abra a URL no **Safari** → Compartilhar → **Adicionar à Tela de Início** → abra pelo ícone (não pelo Safari).

- [ ] Toca com a tela bloqueada por mais de 20 minutos
- [ ] **Avança sozinho pra próxima faixa com a tela bloqueada** (o ponto que mais costuma falhar)
- [ ] Controles da tela de bloqueio funcionam: pausar, próxima, anterior, arrastar a posição
- [ ] Capa e título aparecem na tela de bloqueio
- [ ] Continua tocando ao trocar de app
- [ ] Baixe 2 faixas, ative o modo avião, feche e reabra o app: abre e toca as baixadas
- [ ] Toque "Pedir armazenamento persistente" e veja o resultado no log
- [ ] Depois de 3 a 7 dias sem abrir, as faixas baixadas continuam marcadas como "offline"

O **log** no fim da página fica salvo entre aberturas. Linhas com `[oculto]` aconteceram com a tela bloqueada ou o app em segundo plano.
Se aparecer `terminou "...", avançando sozinho` seguido de `tocando "..."` com `[oculto]`, o avanço automático funcionou.
Um `play() recusado: NotAllowedError` com `[oculto]` logo depois do `terminou` significa que o iOS bloqueou: é o sinal pra ir de Expo.

## Como funciona

- `app.js`: um único `<audio>`, Media Session (tela de bloqueio), avanço automático no evento `ended`, botão de baixar.
- Faixa baixada fica no Cache Storage (`pastel-audio-v1`) e toca a partir de um `blob:` URL, sem depender do service worker interceptar o áudio.
- `sw.js`: só guarda a "casca" do app (HTML/CSS/JS) pra ele abrir offline.
- `_headers`: impede o Pages de cachear `sw.js` e `tracks.json`, pra mudanças aparecerem na hora.
