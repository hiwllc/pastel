# Roadmap — Player de Músicas Local

> Legenda de status: 🔲 pendente · 🔄 em andamento · ✅ feito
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
- [x] Lista de faixas aparece na UI do renderer

---

## 2. Player básico
**Status:** 🔲 pendente

Player de áudio funcional: play/pause/seek/volume, fila de reprodução, exibição de waveform.

Critérios de aceite:
- [ ] Play/pause/seek funcionando para os formatos suportados
- [ ] Waveform renderizada na UI
- [ ] Estado do player (faixa atual, posição) não trava a UI
- [ ] Precisa estar no tray

---

## 3. Detecção de BPM e tonalidade (Camelot)
**Status:** 🔲 pendente

Analisar cada faixa com `essentia.js` pra extrair BPM e tonalidade, convertendo a tonalidade pra notação Camelot (ex: "8A"), e persistir esses valores junto da faixa no banco.

Critérios de aceite:
- [ ] Análise roda em worker/background, sem bloquear a UI
- [ ] BPM e Camelot key ficam salvos por faixa no banco
- [ ] UI exibe BPM e Camelot key na lista de faixas
- [ ] Notação Camelot correta (não confundir com notação musical tradicional)

---

## 4. Playlists
**Status:** 🔲 pendente

CRUD de playlists: criar, renomear, excluir, adicionar/remover faixas, reordenar.

Critérios de aceite:
- [ ] Criar/renomear/excluir playlist
- [ ] Adicionar/remover faixa de uma playlist
- [ ] Reordenar faixas dentro da playlist
- [ ] Dados persistidos no banco local

---

## 5. Hot cues por playlist
**Status:** 🔲 pendente

Hot cues associados a uma combinação faixa+playlist (não globais por faixa) — a mesma faixa pode ter cues diferentes em playlists diferentes.

Critérios de aceite:
- [ ] Schema do banco reflete hot cue = (faixa, playlist, posição, label/cor)
- [ ] UI permite criar/editar/remover hot cues durante a reprodução
- [ ] Hot cues de uma playlist não aparecem/afetam outra playlist

---

## 6. Exportação Rekordbox XML
**Status:** 🔲 pendente

Exportar uma playlist (com faixas, BPM, key, hot cues) em XML compatível com o Rekordbox.

Critérios de aceite:
- [ ] XML segue o schema oficial (`DJ_PLAYLISTS` → `COLLECTION` → `PLAYLISTS`)
- [ ] Faixas, BPM, Camelot key e hot cues exportados corretamente
- [ ] XML gerado abre sem erro no Rekordbox (ou validado contra um XML de referência real)
