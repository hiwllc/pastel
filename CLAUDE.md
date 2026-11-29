# CLAUDE.md

Monorepo do Pastel (repositório `hiwllc/pastel`). Cada app tem seu próprio `CLAUDE.md` com os detalhes; este arquivo só explica como as peças se encaixam.

## Estrutura

```
apps/
  desktop/   Pastelplay — player local em Electron + React (pacote `pastelplay`). Ver apps/desktop/CLAUDE.md
  radio/     pastel-radio — rádio pessoal em Express que toca o set de trance pelo navegador. Ver apps/radio/CLAUDE.md
packages/    (vazio por enquanto) — pacotes compartilhados, ex. `shared` com os tipos de faixa/playlist
spikes/      testes descartáveis; pwa-audio validou a PWA no iPhone (fase 0 do plano de nuvem)
```

Planejados (fase 1 em diante do plano "Pastel na nuvem — plano de arquitetura"): `apps/api` (Cloudflare Workers + Hono + D1), `apps/web` (PWA) e `packages/shared` (tipos usados pelos três).

## Workspace

- pnpm 11, workspace definido em `pnpm-workspace.yaml` (`apps/*` e `packages/*`). `shamefullyHoist` e `allowBuilds` ficam aqui na raiz, valendo pro workspace inteiro.
- **`apps/radio` fica fora do workspace de propósito**: continua usando npm com o `package-lock.json` próprio (`npm install` / `npm start` dentro de `apps/radio`). Migrar pra pnpm é uma decisão separada.
- `pnpm install` na raiz instala tudo. Os scripts da raiz delegam: `pnpm dev`/`build`/`build:mac` vão pro desktop (`--filter pastelplay`), e `pnpm typecheck`/`lint`/`test` rodam em todos os pacotes (`-r`). É isso que o CI (`.github/workflows/ci.yml`) chama.
- O release (`.github/workflows/release.yml`) roda o `electron-builder` com `pnpm --filter pastelplay exec`, ou seja, dentro de `apps/desktop`.

## Release do app desktop

Automatizado com release-please (`release-please-config.json` + `.release-please-manifest.json` na raiz):

1. Todo push na `main` atualiza um PR "chore(main): release X" com a próxima versão e o CHANGELOG de `apps/desktop`, gerados das mensagens de commit. Por isso os commits seguem Conventional Commits (`feat:`, `fix:`, `perf:` entram no CHANGELOG).
2. Merge desse PR → tag `vX` + release **em rascunho** + instaladores de macOS/Windows/Linux anexados. Publicar a release é manual, pelo GitHub (os builds não são assinados).
3. Botão: Actions → Release → Run workflow. Campo "versão" preenchido força a próxima versão (grava `release-as` na config; o workflow remove sozinho depois da release). Vazio, só roda o release-please na hora.

Versionamento: `versioning: prerelease` enquanto o app está em beta (`0.1.0-beta.2` → `0.1.0-beta.3`). Pra sair do beta, use o botão com a versão final (ex.: `0.1.0` ou `1.0.0`) e, se quiser releases estáveis dali em diante, troque `versioning`/`prerelease` na config.

Tags sem prefixo de pacote (`include-component-in-tag: false` → `v0.2.0`, não `pastelplay-v0.2.0`), porque o `electron-builder` publica na release da tag `v${version}`. Quando `apps/api`/`apps/web` tiverem releases próprias, isso precisa virar tag com componente e o `electron-builder.yml` acompanhar.

Pré-requisito no GitHub: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests" ligado, senão o release-please não consegue abrir o PR.
- Biome: cada pacote tem o seu `biome.json` (hoje só o desktop). Não há config na raiz, pra `apps/radio` (CommonJS, outro estilo) não ser lintado junto.

## Fora do git

`apps/radio/data/` (banco + cache de áudio, centenas de MB), `.env`, `spikes/*/out/` (áudio convertido) e `spikes/pwa-audio/tracks.json` (tem a URL pública do bucket; o modelo é o `tracks.example.json`).
