# AGENTS.md

> Instruções para agentes de IA (Codex e similares) trabalhando neste repositório.

## Visão geral do projeto

Player/gerenciador de músicas **local**, construído com **Electron + TypeScript**. O app roda 100% offline, lendo e indexando arquivos de áudio direto do sistema de arquivos do usuário — sem backend remoto, sem streaming.

Funcionalidades centrais:
- Importação e indexação de biblioteca musical local (MP3, WAV, FLAC etc.)
- Playlists (criar, renomear, excluir, adicionar/remover/reordenar faixas)
- Favoritar faixas
- Player de áudio com waveform (play/pause/seek/volume/skip)

> Funcionalidades voltadas a DJ (detecção de BPM/tonalidade Camelot, hot cues por playlist, exportação Rekordbox) foram despriorizadas por enquanto — ver `ROADMAP.md` pro status atual de cada item ("não planejado por enquanto"). O conhecimento de domínio abaixo é mantido como referência técnica caso esses itens voltem a ser priorizados.

## Stack técnica

- **Electron** (via `electron-vite`) — shell desktop, IPC entre processo `main` e `renderer`
- **TypeScript** — modo `strict` em todo o projeto
- **React + Vite** — UI do renderer
- **essentia.js** (WASM) — instalado desde o scaffold inicial pra detecção de BPM/tonalidade (Camelot), mas ainda não usado em código nenhum (feature despriorizada por enquanto, ver nota acima)
- **better-sqlite3 + Drizzle ORM** — persistência local da biblioteca (mesmo padrão de schema/queries usado no projeto Next.js, só troca o driver pra SQLite)
- **Biome** — lint + format
- Gerenciador de pacotes: **pnpm**

## Comandos

```bash
pnpm install         # instalar dependências
pnpm dev             # modo desenvolvimento (main + renderer, hot reload)
pnpm build           # build de produção
pnpm lint            # checar lint/format (Biome)
pnpm typecheck       # checar tipos TypeScript
pnpm test            # rodar testes
```

> Ajustar os scripts acima para refletir o `package.json` real do projeto.

## Estrutura de pastas

```
src/
  main/        # processo principal (IPC, file system, banco local)
  renderer/    # interface do usuário
  shared/      # tipos e utilitários compartilhados entre main/renderer
```

## Convenções de código

- TypeScript em `strict` mode; evitar `any`.
- **Nunca usar `interface`. Sempre usar `type`** para definir formatos de objeto, props, retornos etc. Inclusive ao estender/combinar formatos, usar intersection (`type A = B & C`) em vez de `interface A extends B`.
- Comunicação main ↔ renderer **sempre** via `contextBridge` + `ipcRenderer.invoke` / `ipcMain.handle`. Nunca expor Node direto ao renderer.
- `contextIsolation: true` e `nodeIntegration: false` — não desativar isso para "facilitar".
- Arquivos: `kebab-case.ts`. Componentes de UI: `PascalCase.tsx`.
- Lógica de domínio (BPM/key detection, parsing/geração de XML) separada da camada de UI — deve ser testável sem renderizar nada.
- Sem `console.log` solto em código de produção; usar um logger central.
- Formatação e lint seguem o Biome — não introduzir regras conflitantes de ESLint/Prettier.
- Nunca use o comparador && para renderição condicional prefira sempre usar ternário, em vez de `condition && render` use `condition ? render : null`

## Conhecimento de domínio que o agente precisa ter

- **Camelot notation**: é um sistema de notação de tonalidade usado por DJs (ex.: "8A"), diferente da notação musical tradicional ("Am"). Não confundir nem "simplificar" para a notação clássica.
- **Hot cues são por playlist**, não globais por faixa — atenção especial ao modelar isso no schema de dados.
- **Export Rekordbox**: o XML deve seguir o schema oficial (`DJ_PLAYLISTS` → `COLLECTION` → `PLAYLISTS`). Não inventar tags ou estrutura.
- Todas as operações de leitura/escrita em disco (scan de biblioteca, export de XML) ficam no processo **main**, nunca no renderer.

## O que NÃO fazer

- Não adicionar dependências pesadas sem necessidade clara — o app deve permanecer leve.
- Não quebrar o isolamento de contexto do Electron.
- Não remover testes existentes sem substituí-los por equivalentes.
- Não commitar arquivos de áudio de teste grandes no repositório.

## Checklist antes de finalizar uma tarefa

1. `pnpm typecheck` sem erros
2. `pnpm lint` sem erros
3. `pnpm test` passando
4. Testar manualmente o fluxo afetado com `pnpm dev`
