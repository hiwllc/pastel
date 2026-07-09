# CLAUDE.md

Este arquivo fornece orientação ao Claude Code (claude.ai/code) ao trabalhar com código neste repositório.

## Visão geral do projeto

Pastelplay é um player/gerenciador de músicas **local**, construído com **Electron + TypeScript**. O app roda 100% offline, lendo e indexando arquivos de áudio direto do sistema de arquivos do usuário — sem backend remoto, sem streaming.

Status das funcionalidades centrais (fonte de verdade completa em `ROADMAP.md`):

- [x] Importação e indexação de biblioteca local (MP3, WAV, FLAC, AIFF)
- [ ] Player básico (play/pause/seek/volume, waveform, tray)
- [ ] Detecção de BPM e tonalidade (notação **Camelot**)
- [ ] Playlists (CRUD)
- [ ] Hot cues por playlist (não globais por faixa)
- [ ] Exportação de playlists em XML compatível com **Rekordbox**

## Comandos

```bash
pnpm install              # instalar dependências
pnpm dev                  # modo desenvolvimento (main + renderer, hot reload)
pnpm build                # typecheck + build de produção
pnpm start                 # preview de um build de produção
pnpm lint                  # Biome check (lint + format)
pnpm format                 # Biome write (auto-format)
pnpm typecheck              # typecheck:node + typecheck:web
pnpm typecheck:node          # typecheck de src/main, src/preload, src/shared
pnpm typecheck:web            # typecheck de src/renderer, src/shared
pnpm test                     # roda os testes com vitest
pnpm db:studio                 # abre o Drizzle Studio no banco sqlite do app
pnpm build:mac|win|linux        # instaladores via electron-builder
```

Para rodar um único arquivo de teste: `pnpm vitest run src/main/library-scanner.test.ts`. Os testes ficam junto do código que cobrem (`*.test.ts`), hoje só em `src/main`.

## Arquitetura

Estrutura padrão de três processos do `electron-vite`, conectados via `src/shared`:

- `src/main` — processo principal. Dono do banco, do acesso ao filesystem e dos handlers de IPC. Nada aqui roda no renderer.
- `src/preload` — única ponte entre main e renderer, via `contextBridge`.
- `src/renderer/src` — UI em React (Vite), roteada com `react-router-dom` + `electron-router-dom`.
- `src/shared` — tipos e constantes usados tanto pelo main quanto pelo renderer (`ipc.ts`, `library.ts`), pra evitar que os dois lados divirjam nos formatos de dados.

**Padrão de IPC**: toda chamada main↔renderer é um canal nomeado, declarado uma vez em `src/shared/ipc.ts` (`IPC_CHANNELS` + tipo `AppApi`), registrado em `src/main/index.ts` via `ipcMain.handle(...)`, implementado em `src/main/ipc-handlers.ts` e exposto ao renderer em `src/preload/index.ts` via `contextBridge.exposeInMainWorld('api', api)`. O renderer chama `window.api.*`. Adicionar uma nova chamada de IPC significa mexer nesses quatro arquivos. `contextIsolation: true`, `nodeIntegration: false` e `sandbox: true` estão setados em `src/main/index.ts` e não devem ser relaxados.

**Composição do processo main** (`src/main/index.ts`): em `app.whenReady()`, monta `initializeDatabase()` → `createLibraryRepository(database)` → `createLibraryScanner({ repository })` → `createIpcHandlers({...})`. Dependências como `chooseLibraryDirectory` e `confirmLibraryReset` (diálogos nativos) são injetadas como funções em `createIpcHandlers`, o que permite testar os handlers com fakes em `ipc-handlers.test.ts` em vez de precisar do Electron de verdade. Seguir esse padrão de dependência injetada em novos handlers, em vez de chamar `dialog`/APIs do `electron` direto dentro do corpo do handler.

**Camada de dados**: `better-sqlite3` + Drizzle ORM. Schema em `src/main/database/schema.ts`; a conexão sqlite e as migrações manuais (`ALTER TABLE`) pra instalações existentes ficam em `src/main/database/index.ts` (`initializeDatabase`) — o projeto não roda `drizzle-kit migrate`, e sim `CREATE TABLE IF NOT EXISTS` + checagem de presença de coluna, tudo idempotente. Ao adicionar uma coluna nova, é preciso atualizar o schema do Drizzle **e** adicionar o guard de `ALTER TABLE` correspondente aqui. `drizzle.config.ts` aponta `drizzle-kit`/`db:studio` pro mesmo caminho de sqlite por SO que o Electron usa (`app.getPath('userData')`), sobrescrevível via `PASTELPLAY_DB_PATH`.

**Scan de biblioteca** (`src/main/library-scanner.ts`): percorre um diretório recursivamente (`findAudioFiles`), filtra por `SUPPORTED_EXTENSIONS`, lê tags com `music-metadata` e faz upsert no repositório usando o `path` do arquivo como chave (re-scan não duplica). Scan e qualquer I/O de disco precisam ficar no processo main — nunca chamar `fs`/`music-metadata` no renderer.

**Repositório** (`src/main/library-repository.ts`): único módulo que fala a sintaxe de query do Drizzle; converte o blob `coverData` salvo em uma `data:` URL (`coverUrl`) pro renderer, já que buffer bruto não deveria atravessar o IPC como está.

**Roteamento**: rotas declaradas em `src/renderer/src/routes.tsx` usando o `Router` do `electron-router-dom`, configurado em `src/shared/electron-router.ts` (id de janela único `'main'`, porta 5173 do dev server, igual ao Vite).

## Convenções de código

Vêm do `AGENTS.md` (arquivo de instruções voltado a agentes Codex, já presente no repo — mantido em paralelo a este; vale consultar direto pra qualquer coisa não coberta aqui).

- [ ] TypeScript em modo `strict` em todo lugar; evitar `any`.
- [ ] **Nunca usar `interface`. Sempre usar `type`** para formas de objeto, props, retornos — inclusive em composição, usando intersection (`type A = B & C`) em vez de `interface A extends B`. O Biome cobra isso (`useConsistentTypeDefinitions: style`).
- [ ] Arquivos em `kebab-case.ts`. Componentes de UI: nomes exportados em `PascalCase`, dentro de arquivos `kebab-case.tsx`.
- [ ] Lógica de domínio (parsing de metadata, futura detecção de BPM/key, futura exportação de XML) separada da UI e testável sem renderizar nada — ver como `library-scanner.ts` e `library-repository.ts` recebem dependências injetadas por esse motivo.
- [ ] Sem `console.log` solto em caminho de código de produção.
- [ ] Preferir ternário a `&&` pra renderização condicional: `condition ? render : null`, nunca `condition && render`.
- [ ] Formatação/lint só via Biome (`biome.json`): aspas simples, sem ponto-e-vírgula (ASI). Não introduzir config de ESLint/Prettier que possa conflitar.

## Conhecimento de domínio

- **Notação Camelot** (ex.: `"8A"`) é o sistema usado por DJs pra tonalidade detectada — diferente da notação tradicional (`"Am"`). Não confundir nem "simplificar" pra notação clássica.
- **Hot cues são por playlist**, não globais por faixa — a mesma faixa pode ter cues diferentes em playlists diferentes. Modelar isso explicitamente no schema quando essa feature for implementada.
- **Exportação Rekordbox XML** precisa seguir o schema oficial (`DJ_PLAYLISTS` → `COLLECTION` → `PLAYLISTS`) — não inventar tags ou estrutura.
- Toda leitura/escrita em disco (scan de biblioteca, exportação de XML) fica no processo **main**, nunca no renderer.

## Fluxo de trabalho guiado pelo roadmap

`ROADMAP.md` é a fonte de verdade pra ordem das features e critérios de aceite; `CHANGELOG.md` (formato Keep a Changelog, tudo em `[Unreleased]` por enquanto) ganha uma entrada curta sempre que um item do roadmap é concluído. Ao pegar "a próxima feature" sem outra especificação, tratar o primeiro item `🔲 pendente` de cima pra baixo em `ROADMAP.md` como a tarefa, sem pular a ordem sem perguntar.

## Backlog técnico / ideias futuras

Ainda não priorizadas nem agendadas no `ROADMAP.md` — só uma lista de ideias de refatoração e funcionalidades levantadas durante o desenvolvimento, pra ir sendo trabalhadas aos poucos. Não implementar nenhuma delas de forma proativa; esperar serem puxadas explicitamente.

- [ ] **Importação em lotes**: `library-scanner.ts` processa os arquivos descobertos um a um, em sequência, dentro de um `for` — em bibliotecas grandes isso fica lento. Importar em lotes (ex.: ~20 músicas por vez) em vez de tudo de uma vez.
- [ ] **Cache da listagem da biblioteca**: `LibraryPage` (`src/renderer/src/pages/library.tsx`) chama `window.api.library.list()` toda vez que a página monta — ao sair da Home e voltar pra Biblioteca, refaz a busca completa da lista (não é um re-scan de disco, mas ainda assim busca tudo de novo via IPC, incluindo capas em base64). Adicionar algum tipo de cache pra evitar refazer essa busca toda vez que a tela é revisitada.
- [x] **Lista de músicas paginada**: `repository.list({ limit, offset })` agora pagina no banco (`limit`/`offset` + `count()` pro total), IPC `library:list` recebe esses params, e `LibraryPage` carrega em páginas de 50 com botão "Carregar mais".
- [ ] **Mostrar progresso do scan durante o loading**: hoje o scan só retorna o resultado final; a UI mostra "Indexando..." genérico enquanto isso. Emitir progresso (ex.: evento de IPC com a pasta/arquivo atual sendo lido) pra exibir isso no lugar do loading genérico.
- [ ] **Gênero da música**: schema de `tracks` (`src/main/database/schema.ts`) não tem campo `genre`. `music-metadata` já expõe `common.genre`; adicionar coluna no schema + guard de migração em `database/index.ts` + extração no scanner, seguindo o mesmo padrão usado pra `album`/`coverData`.

### Ideias de performance e usabilidade (sugestões adicionais)

Levantadas ao ler o restante do código do renderer — mesma regra do resto do backlog: não implementar de forma proativa, só a lista pronta pra puxar quando fizer sentido.

- [ ] **Fetch duplicado da biblioteca em cada navegação**: `Layout` (`src/renderer/src/layout.tsx`) e `LibraryPage` (`src/renderer/src/pages/library.tsx`) cada um chama `window.api.library.list()` de forma independente ao montar — o primeiro só pra saber `hasTracks`, o segundo pra exibir a lista. Isso dobra a busca completa da biblioteca a cada troca de rota. Levantar esse estado pra um contexto/store compartilhado no renderer resolveria isso junto com o cache já listado acima.
- [ ] **Capas de álbum embutidas como base64 em cada resposta de `list()`**: `library-repository.ts` converte `coverData` num `data:` URL em toda faixa retornada, então o payload de IPC cresce proporcionalmente ao número de faixas com capa. Servir as capas sob demanda (ex.: protocolo customizado do Electron, tipo `pastel-cover://<id>`, carregado direto pela tag `<img>`) evitaria embutir esses bytes em todo `list()`.
- [ ] **Virtualização da lista de faixas**: `TrackCard` renderiza uma linha (com `<img>`) por faixa sem nenhuma virtualização; em bibliotecas com milhares de músicas isso pesa no DOM e no scroll mesmo depois de paginar. Vale complementar a paginação com uma lista virtualizada (ex.: `react-window`/`virtua`).
- [ ] **Campo de busca do Header é só visual**: o `<input>` em `header.tsx` não tem estado nem `onChange` — não filtra nada hoje. Conectar de verdade (filtro client-side por título/artista, ou uma busca via IPC se a lista for paginada no banco) daria uma forma real de achar música numa biblioteca grande.
- [ ] **Botões só com ícone sem texto acessível**: controles como `DotsThree` (`track-card.tsx`), `SkipBack`/`Pause`/`SkipForward`/`SpeakerLow` (`player.tsx`) não têm `aria-label`/`title`, o que atrapalha leitor de tela e não mostra tooltip nativo no hover. Adicionar `aria-label` nesses botões.
- [ ] **Falhas do scan sem detalhe**: hoje o erro de importação só mostra `"N arquivo(s) não puderam ser lidos"` (`layout.tsx`/`library.tsx`), sem dizer quais. Guardar os paths que falharam no resultado do scan e oferecer um "ver detalhes" ajudaria o usuário a saber o que revisar manualmente.
