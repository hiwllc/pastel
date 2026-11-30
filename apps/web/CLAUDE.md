# CLAUDE.md — apps/web

PWA do Pastel no celular: React 19 + Vite + Tailwind v4 (mesma stack e paleta do renderer do desktop), sem backend próprio. Fala só com `apps/api`, com os tipos de `@pastel/shared`.

## Comandos

```bash
pnpm dev:web            # na raiz; Vite em :5180 com host liberado (o celular acessa pelo IP do Mac)
pnpm --filter @pastel/web build|typecheck|lint|test
```

Porta 5180, não 5173: o renderer do desktop (electron-vite) já usa a 5173 em `pnpm dev`. A origem local liberada no CORS da API (`ALLOWED_ORIGINS` no `wrangler.jsonc`) é a 5180.

## Arquitetura

- **Sessão** (`session.ts`, `session-context.tsx`): `{ apiUrl, token, deviceId, deviceName }` no `localStorage`. Sem sessão, toda rota vai pra `/pair`. `signOut()` revoga o próprio aparelho na API (best-effort) e apaga a cópia local (IndexedDB).
- **Pareamento** (`pages/pair.tsx`): o QR do desktop é `WEB_APP_URL/pair?api=<origem da API>&code=<código>` (montado pela API em `POST /v1/pairing-codes`). Com os dois parâmetros, o resgate roda sozinho e o `navigate(..., { replace: true })` tira o código (de uso único) da barra e do histórico. `autoClaimed` (ref) impede a segunda tentativa do StrictMode em dev, que gastaria o código e daria "inválido". Sem link, a pessoa digita o código de 8 caracteres; a API sugerida vem de `VITE_API_URL` (`.env.production`).
- **Biblioteca local** (`db.ts`, `sync.ts`, `library-context.tsx`): IndexedDB (lib `idb`) com `tracks`, `playlists`, `covers` (URLs assinadas de capa) e `meta` (marca do último sync). Abre mostrando a cópia local na hora e sincroniza por cima: `syncLibrary` pede `?updatedSince=<serverTime anterior>` (a primeira vez, tudo), aplica os avisos de remoção (`deletedAt` → apaga localmente) e grava a marca **na mesma transação** dos dados, então um app fechado no meio do sync não perde mudanças. Sincroniza ao abrir e ao voltar pro app (`visibilitychange`, no máximo a cada 30 s). 401 = aparelho revogado (pelo desktop) → `signOut()` e volta pro pareamento.
- **Só faixas tocáveis**: `readLibrary` filtra `hasAudio`, e `resolvePlaylistTracks` monta a playlist na ordem dela pulando as que ainda estão subindo (contadas em `pending`). O manifesto da playlist pode citar faixas sem áudio, porque o desktop sobe o manifesto antes das faixas.
- **Capas** (`covers.ts`, `components/cover-image.tsx`): URL assinada de 24 h, pedida só quando a capa entra na tela (`IntersectionObserver`), cacheada em memória e no IndexedDB, renovada 10 min antes de vencer; pedidos simultâneos da mesma capa viram um só. Offline, devolve a última URL conhecida (o cache HTTP do navegador pode ter a imagem).
- **Player** (`player-context.tsx`, `queue.ts`): um `<audio>` só, renderizado pelo provider (fora das rotas: a música não para ao trocar de tela). URLs de streaming (6 h) num cache próprio (`createStreamUrlCache`). **Ao começar uma faixa, a URL da próxima já é buscada**, e no `ended` a troca é síncrona quando ela está no cache (`peek`): com a tela bloqueada o iOS pode não esperar uma ida à rede entre uma faixa e outra. Erro no `<audio>` (provável URL vencida depois de horas pausado) → pede outra URL uma vez e continua de onde parou. "Anterior" com mais de 3 s volta pro começo da faixa (`previousTarget`).
- **Tela bloqueada** (Media Session): título/artista/capa, play, pause, anterior, próxima e `seekto`. `seekbackward`/`seekforward` vão **explicitamente como `null`**: se ficarem registrados (ou o navegador inferir), o iOS mostra ±10 s no lugar de anterior/próxima. Era o problema do protótipo da fase 0 (`spikes/pwa-audio`).
- **Service worker** (`public/sw.js`, só no build): guarda a casca do app. `/assets/*` (hash no nome) é cache-first; navegação e o resto é rede-primeiro com fallback pro cache, e qualquer rota offline cai no `/` em cache (o app é SPA). Não intercepta outras origens (API, R2, fontes). `public/_headers` impede o Cloudflare Pages de guardar o `sw.js` em cache HTTP.
- `vite-env.d.ts` usa `interface` (com `biome-ignore`): é a única exceção à regra "sempre `type`" do monorepo, porque estender o `ImportMetaEnv` do Vite exige declaration merging.

## Testes

Vitest + jsdom + `fake-indexeddb` (IndexedDB em memória, `src/test-setup.ts`). Lógica fora dos componentes (sync, capas, fila, cliente da API, sessão) tem teste unitário. O fluxo inteiro (pareamento pelo link do QR, biblioteca, playlist, tocar, avanço automático, anterior, abrir offline, aparelho revogado) foi verificado com Playwright + Google Chrome contra `wrangler dev`; o Chromium puro não serve pra isso, porque não toca AAC.
