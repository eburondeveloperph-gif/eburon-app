#!/bin/zsh
set -euo pipefail

PW_FILE="/Users/master/all-claworks/output/eburon-site/codex-bridge/runtime/eu_ssh_password.txt"
if [[ ! -s "$PW_FILE" ]]; then
  echo "missing password file: $PW_FILE" >&2
  exit 1
fi
PW="$(<"$PW_FILE")"

exec /opt/homebrew/bin/sshpass -p "$PW" /usr/bin/ssh \
  -o ExitOnForwardFailure=yes \
  -o ServerAliveInterval=30 \
  -o ServerAliveCountMax=3 \
  -o StrictHostKeyChecking=no \
  -N \
  -R 127.0.0.1:3308:127.0.0.1:3307 \
  -p 65002 \
  u420196963@82.25.83.68
