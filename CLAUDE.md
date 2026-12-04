# CLAUDE.md

Monorepo do Pastel (repositório `hiwllc/pastel`). Cada app tem seu próprio `CLAUDE.md` com os detalhes; este arquivo só explica como as peças se encaixam.

## Estrutura

```
apps/
  desktop/   Pastelplay — player local em Electron + React (pacote `pastelplay`). Ver apps/desktop/CLAUDE.md
  api/       API do Pastel na nuvem — Cloudflare Workers + Hono + D1 + R2 (pacote `@pastel/api`). Ver apps/api/CLAUDE.md
  web/       App do celular — PWA em React + Vite que toca o que o desktop enviou pra nuvem (pacote `@pastel/web`). Ver apps/web/CLAUDE.md
  radio/     pastel-radio — rádio pessoal em Express que toca o set de trance pelo navegador. Ver apps/radio/CLAUDE.md
packages/
  shared/    `@pastel/shared` — contrato HTTP da API (tipos + limites), TS puro exportado sem build
spikes/      testes descartáveis; pwa-audio validou a PWA no iPhone (fase 0 do plano de nuvem)
```

Como as peças da nuvem se conversam: o desktop envia faixas e playlists pra `apps/api` (fase 2) e gera o código/QR de pareamento; o `apps/web` pareia por esse QR e lê da API, escrevendo só curtidas e reproduções (fase 3). Os três usam o contrato de `@pastel/shared`. O desktop ainda tem os tipos locais próprios em `apps/desktop/src/shared` (ids numéricos do SQLite local, que não são os mesmos da nuvem). Qualquer resposta nova da API ganha um tipo em `@pastel/shared` usado nos dois lados: `GET /v1/devices` devolvia `{ devices }` e o desktop esperava a lista direto, e só o teste de ponta a ponta pegou isso, porque não havia tipo compartilhado.

`@pastel/shared` exporta `./src/index.ts` direto (`exports` no package.json), sem etapa de build: quem importa (wrangler/esbuild, Vite, electron-vite) compila o TS. Dependência por `workspace:*`.

## Workspace

- pnpm 11, workspace definido em `pnpm-workspace.yaml` (`apps/*` e `packages/*`). `shamefullyHoist` e `allowBuilds` ficam aqui na raiz, valendo pro workspace inteiro.
- **`apps/radio` fica fora do workspace de propósito**: continua usando npm com o `package-lock.json` próprio (`npm install` / `npm start` dentro de `apps/radio`). Migrar pra pnpm é uma decisão separada.
- `pnpm install` na raiz instala tudo. Os scripts da raiz delegam: `pnpm dev`/`build`/`build:mac` vão pro desktop (`--filter pastelplay`), `pnpm dev:web`/`build:web` pro app do celular, `pnpm dev:api` pra API, e `pnpm typecheck`/`lint`/`test` rodam em todos os pacotes (`-r`). É isso que o CI (`.github/workflows/ci.yml`) chama.
- O release (`.github/workflows/release.yml`) roda o `electron-builder` com `pnpm --filter pastelplay exec`, ou seja, dentro de `apps/desktop`.

## Deploy da API, do app do celular e da landing page

Todo push na `main` publica os três, no job `deploy` do `ci.yml`, depois que os testes passam: migrações do D1 → Worker → app do celular (Pages, projeto `pastel-app`) → landing page (Pages, projeto `pastel-play`, só no repositório original). Precisa dos secrets `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` no GitHub (README, "Deploy automático"); sem eles o job só avisa e termina verde (forks). Publica sempre, sem filtrar por pasta alterada: um deploy que falhou é refeito pelo próximo push.

**Migração precisa funcionar com a API antiga**, que continua no ar até o passo seguinte, e com desktops antigos, que atualizam quando a pessoa quiser: adicionar coluna pode, renomear ou apagar não.

**Nunca rode `wrangler pages project create` dentro de `apps/api`**: sem `--force`, o wrangler desvia pra Workers e publica o que achar no `wrangler.jsonc` da pasta. Em 2026-12-04 isso pôs no ar uma segunda cópia da API, ligada ao banco de produção (apagada em seguida).

## Release do app desktop

Automatizado com release-please (`release-please-config.json` + `.release-please-manifest.json` na raiz):

1. Todo push na `main` atualiza um PR "chore(main): release X" com a próxima versão e o CHANGELOG de `apps/desktop`, gerados das mensagens de commit. Por isso os commits seguem Conventional Commits (`feat:`, `fix:`, `perf:` entram no CHANGELOG).
2. Merge desse PR → tag `vX` + release **em rascunho** + instaladores de macOS/Windows/Linux anexados. Publicar a release é manual, pelo GitHub (os builds não são assinados). Ao publicar, desmarque "Set as a pre-release" e marque "Set as the latest release": o aviso de versão nova do desktop só enxerga a release Latest.
3. Botão: Actions → Release → Run workflow. Campo "versão" preenchido força a próxima versão (grava `release-as` na config; o workflow remove sozinho depois da release). Vazio, só roda o release-please na hora.
4. Campo "reconstruir tag" no mesmo botão (ex.: `v0.1.0-beta.3`): gera de novo os instaladores de uma release existente e anexa a ela, substituindo os arquivos de mesmo nome.

Os instaladores são anexados com `gh release upload --clobber`, não pelo publish do `electron-builder` (que roda com `--publish never`). Motivo: o publish do `electron-builder` só anexa se a release ainda estiver no tipo configurado (`releaseType: draft`). Na `v0.1.0-beta.3` o Linux terminou primeiro e anexou, mas quando os jobs de Mac e Windows terminaram a release já estava publicada, e o `electron-builder` pulou o envio com `existing type not compatible with publishing type ... existingType=release publishingType=draft`, sem falhar o job.

O CI não roda no PR do release-please (`paths-ignore` no `ci.yml`): PRs abertos pelo bot do Actions exigiriam aprovação manual a cada release. O CI roda na `main` depois do merge. O filtro é pelos três arquivos que esse PR altera; se o release-please passar a alterar outro (ex.: `extra-files`), inclua lá. Efeito colateral: um PR normal que só mexa em `apps/desktop/package.json` também não roda o CI (mudança de dependência roda, porque altera o `pnpm-lock.yaml`). Se um dia a `main` exigir o check `test` pra aceitar merge, esse PR ficaria travado esperando por ele.

Versionamento: `versioning: prerelease` enquanto o app está em beta (`0.1.0-beta.2` → `0.1.0-beta.3`). Pra sair do beta, use o botão com a versão final (ex.: `0.1.0` ou `1.0.0`) e, se quiser releases estáveis dali em diante, troque `versioning`/`prerelease` na config.

Tags sem prefixo de pacote (`include-component-in-tag: false` → `v0.2.0`, não `pastelplay-v0.2.0`), porque o `electron-builder` publica na release da tag `v${version}`. Quando `apps/api`/`apps/web` tiverem releases próprias, isso precisa virar tag com componente e o `electron-builder.yml` acompanhar.

Pré-requisito no GitHub: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests" ligado, senão o release-please não consegue abrir o PR.
- Biome: cada pacote tem o seu `biome.json`. Não há config na raiz, pra `apps/radio` (CommonJS, outro estilo) não ser lintado junto.

## Fora do git

`apps/radio/data/` (banco + cache de áudio, centenas de MB), `.env`, `spikes/*/out/` (áudio convertido) e `spikes/pwa-audio/tracks.json` (tem a URL pública do bucket; o modelo é o `tracks.example.json`).

## Backlog (desktop + celular)

Ideias combinadas, ainda não agendadas. Não implementar sem ser pedido.

- [x] **Modo aleatório (shuffle)** no desktop e no PWA: botão ao lado de anterior/próxima, on/off persistido em `localStorage` nos dois. Regra comum: a faixa tocando vira a primeira de uma ordem embaralhada com Fisher-Yates (`shuffledFrom`, em `apps/web/src/queue.ts` e `apps/desktop/src/shared/shuffle.ts`), sem repetir até a fila acabar; "anterior" volta por essa ordem; desligar retoma a ordem original a partir da faixa atual. **PWA**: troca a própria `queue` (guarda a original num ref) e já pré-carrega a nova próxima; "Tocar" da playlist começa numa faixa sorteada. **Desktop**: a ordem é sorteada no primeiro skip a partir da faixa atual (`shuffleOrderRef`) e zerada a cada `play()` de uma fila nova; nas recomendações automáticas (fila acabou) o aleatório não se aplica. Limitação aceita: na Biblioteca do desktop, embaralha só as páginas já carregadas (a fila é `useLibrary().tracks`, paginada).
- [x] **Curtidas e histórico do celular voltando pro desktop**: nos dois sentidos, por `POST /v1/activity`. Curtida: vale a mudança mais recente (`likedChangedAt`, que também data o descurtir). Última reprodução: vale a maior. Cada lado guarda o que a API ainda não confirmou (`activity_dirty` no desktop, store `pendingActivity` no celular), envia antes de buscar e tenta de novo depois. Só vale pra faixas que estão na nuvem.
- [x] **Pareamento no iOS sem digitar código**: no iPhone, a página do QR sai com um manifest cujo `start_url` leva o código, e o app instalado pareia sozinho; se não, dá pra copiar o código no Safari e colar no app. Detalhes em `apps/web/CLAUDE.md`. A primeira versão (página sem manifest) falhou no iOS 27.2.1; esta foi confirmada num iPhone de verdade em 02/12/2026.
- [x] **Card de compartilhamento pro Instagram** da faixa tocando, no celular (imagem 1080×1920, ou vídeo de 15 s com um trecho da faixa, pelo menu de compartilhar do sistema). O desktop não tem.
- [x] Avisos de deprecação do Node 20 nas actions do CI (todas em versões que rodam no Node 24).

Decidido **não** fazer: normalização de volume (estilo -14 LUFS do Spotify). As faixas tocam no volume do master, de propósito.
