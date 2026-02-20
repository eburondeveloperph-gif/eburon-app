#!/bin/zsh
set -euo pipefail

ROOT="/Users/master/all-claworks/output/eburon-site/codex-bridge"
RUNTIME="$ROOT/runtime"
TOKEN_FILE="$RUNTIME/bridge_token.txt"

mkdir -p "$RUNTIME"
if [[ ! -s "$TOKEN_FILE" ]]; then
  /usr/bin/openssl rand -hex 24 > "$TOKEN_FILE"
fi

TOKEN="$(<"$TOKEN_FILE")"

exec env \
  BRIDGE_HOST="127.0.0.1" \
  BRIDGE_PORT="3307" \
  BRIDGE_TOKEN="$TOKEN" \
  CODEX_BIN="/Applications/Codex.app/Contents/Resources/codex" \
  CODEX_WORKSPACE="/Users/master/all-claworks" \
  /usr/local/bin/node "$ROOT/server.js"
