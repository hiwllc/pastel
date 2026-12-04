# Roadmap — Player de Músicas Local

> Legenda de status: 🔲 pendente · 🔄 em andamento · ✅ feito · ⏸️ não planejado por enquanto
>
> Convenções de código e stack estão em `AGENTS.md` — sempre consultar antes de implementar qualquer item daqui.

## 0. Scaffold inicial do projeto
**Status:** ✅ feito
Setup do Electron + Vite + React + TypeScript strict + Biome + dependências de domínio. (Via skill `init-electron-music-player`.)

---

## 1. Importação e indexação de biblioteca local
**Status:** ✅ feito

Permitir que o usuário aponte uma pasta do sistema de arquivos e o app escaneie de forma recursiva as pastas dentro da principal, leia metadata (artista, título, álbum, duração, etc.) e indexe os arquivos de áudio (MP3, WAV, FLAC, AIFF) num banco local.

Critérios de aceite:
- [x] Usuário consegue selecionar uma pasta via diálogo nativo do Electron
- [x] Scan roda no processo `main` (nunca no renderer)
- [x] Metadata é extraída e persistida no banco local (better-sqlite3 + Drizzle)
- [x] Re-scan não duplica faixas já indexadas
- [x] Pastas escolhidas são relidas automaticamente ao abrir o app (só arquivos novos ou alterados)
- [x] Lista de faixas aparece na UI do renderer

---

## 2. Player básico
**Status:** 🔄 em andamento

Player de áudio funcional: play/pause/seek/volume, fila de reprodução, exibição de waveform.

Critérios de aceite:
- [x] Play/pause/seek funcionando para os formatos suportados (MP3/WAV/FLAC direto; `.aiff`/`.aif` via transcodificação pra WAV ao servir)
- [ ] Waveform renderizada na UI (adiado — desenho já feito, ver backlog do `CLAUDE.md`)
- [x] Estado do player (faixa atual, posição) não trava a UI
- [x] Precisa estar no tray

---

## 3. Playlists
**Status:** ✅ feito

CRUD de playlists: criar, renomear, excluir, adicionar/remover faixas, reordenar.

Critérios de aceite:
- [x] Criar/renomear/excluir playlist
- [x] Adicionar/remover faixa de uma playlist
- [x] Reordenar faixas dentro da playlist
- [x] Dados persistidos no banco local

---

## 4. Favoritar faixas (Curtidas)
**Status:** ✅ feito

Marcar/desmarcar uma faixa como favorita, com a página "Favoritas" mostrando as faixas curtidas de verdade em vez de dados mockados.

Critérios de aceite:
- [x] Faixa pode ser marcada/desmarcada como favorita (ícone de coração no `TrackCard`)
- [x] Estado persistido no banco local, sobrevive a re-scan
- [x] Página "Favoritas" lista as faixas curtidas de verdade, paginada
- [x] Faixa removida da biblioteca também some das favoritas

---

## 5. Hot cues por playlist
**Status:** ⏸️ não planejado por enquanto

> Funcionalidades voltadas a DJ (hot cues, BPM/Camelot, exportação Rekordbox) foram despriorizadas por enquanto (2026-07-10) — o foco atual é o player/gerenciador de biblioteca local genérico. Critérios de aceite mantidos abaixo como referência, caso o item volte a ser priorizado no futuro.

Hot cues associados a uma combinação faixa+playlist (não globais por faixa) — a mesma faixa pode ter cues diferentes em playlists diferentes.

Critérios de aceite:
- [ ] Schema do banco reflete hot cue = (faixa, playlist, posição, label/cor)
- [ ] UI permite criar/editar/remover hot cues durante a reprodução
- [ ] Hot cues de uma playlist não aparecem/afetam outra playlist

---

## 6. Exportação Rekordbox XML
**Status:** ⏸️ não planejado por enquanto

> Ver nota de despriorização no item 5 acima.

Exportar uma playlist (com faixas, BPM, key, hot cues) em XML compatível com o Rekordbox.

> **Dependência**: os critérios de BPM/Camelot key abaixo dependem do item 7, que agora vem depois deste na ordem — essa parte do export fica bloqueada até lá. Dá pra exportar faixas/hot cues sem BPM/key antes disso, se fizer sentido priorizar.

Critérios de aceite:
- [ ] XML segue o schema oficial (`DJ_PLAYLISTS` → `COLLECTION` → `PLAYLISTS`)
- [ ] Faixas, BPM, Camelot key e hot cues exportados corretamente
- [ ] XML gerado abre sem erro no Rekordbox (ou validado contra um XML de referência real)

---

## 7. Detecção de BPM e tonalidade (Camelot)
**Status:** ⏸️ não planejado por enquanto

> Ver nota de despriorização no item 5 acima.

Analisar cada faixa com `essentia.js` pra extrair BPM e tonalidade, convertendo a tonalidade pra notação Camelot (ex: "8A"), e persistir esses valores junto da faixa no banco.

Critérios de aceite:
- [ ] Análise roda em worker/background, sem bloquear a UI
- [ ] BPM e Camelot key ficam salvos por faixa no banco
- [ ] UI exibe BPM e Camelot key na lista de faixas
- [ ] Notação Camelot correta (não confundir com notação musical tradicional)
