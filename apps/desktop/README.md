# Pastelplay

Player/gerenciador de músicas **local**, construído com Electron + TypeScript. Funciona sem internet e sem conta: lê e indexa arquivos de áudio direto do sistema de arquivos do seu computador. A internet é usada só em dois casos: pra enviar músicas à sua própria nuvem, se você conectar uma, e pra ver se há versão nova (uma consulta ao GitHub ao abrir e uma por dia, sem enviar nada da biblioteca; dá pra desligar no ícone da bandeja, em "Avisar sobre versões novas").

> **Status: beta.** Em desenvolvimento ativo — funcionalidades centrais (biblioteca, player, playlists, favoritos) já funcionam. Veja o [`ROADMAP.md`](./ROADMAP.md) pra status detalhado de cada item.

## Funcionalidades

- Importação recursiva de uma pasta local, com leitura de metadata (título, artista, álbum, gênero, capa, duração) e indexação num banco SQLite local
- Suporte a MP3, WAV, FLAC e AIFF (AIFF é transcodificado pra WAV ao servir, já que o Chromium não decodifica esse formato nativamente)
- Player com play/pause/seek/volume/skip, mostrando a faixa atual na Biblioteca e reorganizando os controles em janelas estreitas
- Playlists: criar, renomear, excluir, adicionar/remover/reordenar faixas
- Favoritar faixas ("Curtidas"), com página dedicada
- Busca por título/artista (Biblioteca, Favoritas, Playlist) e por nome de playlist (Home, Playlists)
- "Tocadas Recentemente" na Home, baseado em histórico real de reprodução
- Ícone na bandeja do sistema (tray) com controles de reprodução — fechar a janela minimiza pro tray em vez de encerrar o app
- Aviso quando sai uma versão nova, com link pra baixar
- Sidebar colapsável (manual ou automática em janelas estreitas), layout responsivo

## Baixar

Builds pra macOS, Windows e Linux ficam disponíveis na [página de Releases](https://github.com/hiwllc/pastel/releases) deste repositório.

> **Aviso**: as builds ainda não são assinadas digitalmente (sem certificado de desenvolvedor Apple/Windows). No macOS isso costuma aparecer como **"'Pastelplay' está danificado e não pode ser aberto"** — não é um arquivo corrompido de verdade, é o Gatekeeper rejeitando um app sem assinatura válida; abra o Terminal e rode `xattr -cr /Applications/Pastelplay.app` (ajuste o caminho se instalou em outro lugar) pra remover a quarentena, depois abra normalmente. No Windows, o SmartScreen pode mostrar um aviso semelhante ("Mais informações" → "Executar assim mesmo").

## Desenvolvimento

Requisitos: [Node.js](https://nodejs.org/) e [pnpm](https://pnpm.io/).

```bash
pnpm install              # instalar dependências
pnpm dev                  # modo desenvolvimento (main + renderer, hot reload)
pnpm build                # typecheck + build de produção
pnpm build:mac|win|linux  # gerar instaladores via electron-builder
pnpm test                 # rodar os testes
pnpm typecheck             # checar tipos (main + renderer)
pnpm lint                   # Biome (lint + format check)
```

Documentação de arquitetura e convenções de código está em [`CLAUDE.md`](./CLAUDE.md).

A landing page ([pastel-play.pages.dev](https://pastel-play.pages.dev)) é um arquivo estático, sem build, em [`docs/`](./docs/index.html).

## Stack

Electron · React · TypeScript (strict) · Vite · Tailwind · Drizzle ORM + better-sqlite3 · Biome

## Licença

Domínio público ([Unlicense](../../LICENSE)). Os instaladores incluem o [ffmpeg](https://ffmpeg.org), que é GPL.
