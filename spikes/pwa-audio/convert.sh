#!/usr/bin/env bash
# Converte arquivos de áudio pra AAC 192 kbps (.m4a) usando o afconvert do macOS.
# Uso: ./convert.sh /caminho/faixa1.aiff /caminho/faixa2.aiff ...
# Saída: ./out/<nome>.m4a
set -euo pipefail
mkdir -p out
for input in "$@"; do
  name="$(basename "${input%.*}")"
  echo "→ $name"
  afconvert -f m4af -d aac -b 192000 "$input" "out/$name.m4a"
done
echo "Pronto: $(ls out | wc -l | tr -d ' ') arquivo(s) em ./out"
