#!/usr/bin/env bash
# Teste de fumaça da API publicada: confere o critério de pronto da fase 1
# contra o R2 de verdade (upload por URL assinada, streaming com Range,
# bucket privado) e apaga tudo que criou no final.
#
# Uso (de apps/api):
#   API_URL=https://pastel-api.SEU-SUBDOMINIO.workers.dev \
#   BOOTSTRAP_TOKEN=... \
#   ./scripts/smoke-test.sh /caminho/de/uma/faixa.m4a
#
# O token nunca é impresso. Sem arquivo, converte um som curto do macOS pra .m4a.
set -euo pipefail

: "${API_URL:?Defina API_URL (ex.: https://pastel-api.seu-subdominio.workers.dev)}"
: "${BOOTSTRAP_TOKEN:?Defina BOOTSTRAP_TOKEN (o mesmo do wrangler secret)}"
API_URL="${API_URL%/}"

FILE="${1:-}"
if [ -z "$FILE" ]; then
  FILE="$(mktemp -t pastel-smoke).m4a"
  # Som do próprio macOS convertido pra AAC, sem instalar nada
  afconvert -f m4af -d aac -b 192000 /System/Library/Sounds/Ping.aiff "$FILE"
fi

# A API só aceita áudio comprimido (o que o desktop vai enviar na fase 2)
case "$(echo "${FILE##*.}" | tr '[:upper:]' '[:lower:]')" in
  m4a|aac) CONTENT_TYPE=audio/mp4 ;;
  mp3) CONTENT_TYPE=audio/mpeg ;;
  *)
    echo "Arquivo precisa ser .m4a, .aac ou .mp3 (recebido: $(basename "$FILE"))."
    echo "Converta antes: afconvert -f m4af -d aac -b 192000 \"$FILE\" /tmp/faixa.m4a"
    exit 1
    ;;
esac

json() { node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const v=JSON.parse(s)$1;console.log(typeof v==='object'?JSON.stringify(v):v)})"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
fail() { printf '  \033[31m✗\033[0m %s\n' "$1"; exit 1; }

SIZE=$(stat -f%z "$FILE")
HASH=$(shasum -a 256 "$FILE" | cut -d' ' -f1)
echo "Testando $API_URL com $(basename "$FILE") ($SIZE bytes)"

[ "$(curl -s "$API_URL/health")" = '{"ok":true}' ] && ok "API no ar" || fail "GET /health não respondeu"

BOOT=$(curl -s -X POST "$API_URL/v1/auth/bootstrap" \
  -H "authorization: Bearer $BOOTSTRAP_TOKEN" -H 'content-type: application/json' \
  -d '{"deviceName":"smoke-test"}')
TOKEN=$(echo "$BOOT" | json '.token' 2>/dev/null) || fail "bootstrap falhou: $BOOT"
DEVICE_ID=$(echo "$BOOT" | json '.device.id')
AUTH="authorization: Bearer $TOKEN"
ok "dispositivo temporário criado"

cleanup() {
  curl -s -o /dev/null -X DELETE "$API_URL/v1/tracks/$HASH" -H "$AUTH" || true
  curl -s -o /dev/null -X DELETE "$API_URL/v1/devices/$DEVICE_ID" -H "$AUTH" || true
}
trap cleanup EXIT

curl -s -f -o /dev/null -X PUT "$API_URL/v1/tracks/$HASH" -H "$AUTH" -H 'content-type: application/json' \
  -d '{"title":"Smoke test","artist":"Pastel"}' && ok "faixa registrada" || fail "PUT /v1/tracks falhou"

UPLOAD=$(curl -s -X POST "$API_URL/v1/tracks/$HASH/uploads" -H "$AUTH" -H 'content-type: application/json' \
  -d "{\"kind\":\"audio\",\"contentType\":\"$CONTENT_TYPE\",\"sizeBytes\":$SIZE}")
UPLOAD_URL=$(echo "$UPLOAD" | json '.url' 2>/dev/null) || fail "pedido de URL de upload falhou: $UPLOAD"
KEY=$(echo "$UPLOAD" | json '.key')
case "$UPLOAD_URL" in *r2.cloudflarestorage.com*) ok "URL de upload assinada pro R2";; *) fail "URL de upload não aponta pro R2: $UPLOAD_URL";; esac

STATUS=$(curl -s -o /tmp/pastel-smoke-put.txt -w '%{http_code}' -X PUT "$UPLOAD_URL" -H "content-type: $CONTENT_TYPE" --data-binary @"$FILE")
[ "$STATUS" = 200 ] && ok "upload direto no R2 (HTTP 200)" || fail "upload no R2 devolveu HTTP $STATUS: $(cat /tmp/pastel-smoke-put.txt)"

WRONG=$(curl -s -o /dev/null -w '%{http_code}' -X PUT "$UPLOAD_URL" -H 'content-type: image/png' --data-binary @"$FILE")
[ "$WRONG" != 200 ] && ok "mesma URL recusa outro tipo de arquivo (HTTP $WRONG)" || fail "URL de upload aceitou content-type diferente"

DONE=$(curl -s -X POST "$API_URL/v1/tracks/$HASH/uploads/complete" -H "$AUTH" -H 'content-type: application/json' \
  -d "{\"kind\":\"audio\",\"key\":\"$KEY\"}")
[ "$(echo "$DONE" | json '.sizeBytes' 2>/dev/null)" = "$SIZE" ] && ok "upload confirmado ($SIZE bytes no R2)" || fail "confirmação falhou: $DONE"

STREAM_URL=$(curl -s "$API_URL/v1/tracks/$HASH/stream" -H "$AUTH" | json '.url')
RANGE=$(curl -s -o /dev/null -w '%{http_code}' -H 'range: bytes=0-1023' "$STREAM_URL")
[ "$RANGE" = 206 ] && ok "streaming com Range (HTTP 206)" || fail "Range devolveu HTTP $RANGE"

curl -s "$STREAM_URL" -o /tmp/pastel-smoke-back.m4a
[ "$(shasum -a 256 /tmp/pastel-smoke-back.m4a | cut -d' ' -f1)" = "$HASH" ] && ok "download idêntico ao arquivo enviado" || fail "arquivo baixado é diferente do enviado"

UNSIGNED=$(curl -s -o /dev/null -w '%{http_code}' "${STREAM_URL%%\?*}")
[ "$UNSIGNED" != 200 ] && ok "bucket privado: sem assinatura não abre (HTTP $UNSIGNED)" || fail "o arquivo abriu SEM assinatura: o bucket está público"

echo
echo "Tudo certo. Limpando: faixa e dispositivo temporário removidos."
