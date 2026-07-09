# Changelog

Todas as mudanças notáveis deste projeto são documentadas aqui.

Formato baseado em [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Como o projeto ainda não tem releases publicados, tudo fica em `[Unreleased]`, organizado por item do `ROADMAP.md`. Quando (e se) fizer sentido taggear uma versão, criar uma seção `## [x.y.z] - AAAA-MM-DD` e mover as entradas relevantes de `[Unreleased]` pra lá.

## [Unreleased]

### Added
- Scaffold inicial do projeto: Electron + Vite + React + TypeScript (strict) + Biome
- IPC de exemplo (`ping`/`pong`) via `contextBridge`, validando o isolamento de contexto
- Dependências de domínio instaladas: `essentia.js`, `better-sqlite3` (com rebuild automático via `electron-rebuild`), `drizzle-orm`
- Tailwind para estilização
- Roteamento do renderer configurado com `react-router-dom` e `electron-router-dom`
- Inteface da página inicial com barra lateral para navegação
- Páginas de Biblioteca e Favoritas adicionadas
- Player Adicionado
- Importação recursiva de biblioteca local com metadata, persistência SQLite e listagem na UI

### Changed
- Listagem da biblioteca agora é paginada (IPC `library:list` recebe `limit`/`offset`), com botão "Carregar mais" na página de Biblioteca em vez de carregar todas as faixas de uma vez

### Fixed
- _(nada ainda)_

---

> **Convenção:** sempre que um item do `ROADMAP.md` for marcado como `✅ feito`, adicionar a entrada correspondente aqui também — em `Added`, `Changed` ou `Fixed`, conforme o caso. Uma linha curta já basta; detalhes técnicos ficam no código/commit.
