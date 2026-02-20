# Codex Bridge (Direct Executor)

Run this service on the machine where Codex CLI is authenticated (your Mac/laptop or a server with working Codex auth).

It exposes:
- `GET /health`
- `POST /v1/codex/run`

The `codex-voice` EU backend can call this bridge directly and return responses to the web UI.

## Start

```bash
cd /Users/master/all-claworks/output/eburon-site/codex-bridge
BRIDGE_HOST=0.0.0.0 \
BRIDGE_PORT=3307 \
BRIDGE_TOKEN='replace-with-strong-token' \
CODEX_BIN='/Applications/Codex.app/Contents/Resources/codex' \
CODEX_WORKSPACE='/Users/master/all-claworks' \
node server.js
```

## Persistent on macOS (launchd)

These files are included:
- `/Users/master/all-claworks/output/eburon-site/codex-bridge/bridge-run.sh`
- `/Users/master/all-claworks/output/eburon-site/codex-bridge/tunnel-run.sh`
- `/Users/master/Library/LaunchAgents/ai.eburon.codexbridge.plist`
- `/Users/master/Library/LaunchAgents/ai.eburon.codexbridge.tunnel.plist`

Useful commands:

```bash
launchctl print gui/$(id -u)/ai.eburon.codexbridge
launchctl print gui/$(id -u)/ai.eburon.codexbridge.tunnel
tail -f /Users/master/all-claworks/output/eburon-site/codex-bridge/runtime/launchd-bridge.out.log
tail -f /Users/master/all-claworks/output/eburon-site/codex-bridge/runtime/launchd-tunnel.out.log
```

## Test

```bash
curl -sS http://127.0.0.1:3307/health

curl -sS -X POST http://127.0.0.1:3307/v1/codex/run \
  -H 'Content-Type: application/json' \
  -H 'X-Bridge-Token: replace-with-strong-token' \
  --data '{"prompt":"say one short line"}'
```

## Wire to EU hosting (`codex-voice`)

Create on EU host:

- `/home/u420196963/.codex_bridge_url`
  - Example: `https://your-bridge-domain`
  - You may also store full endpoint URL ending with `/v1/codex/run`.
- `/home/u420196963/.codex_bridge_token`
  - Same token as `BRIDGE_TOKEN`.

The `codex-voice` backend will:
1. Try Codex bridge first.
2. In bridge-required mode (`.codex_bridge_required=1`), fail fast if bridge is down.
3. Only use local fallback when bridge-required mode is disabled.

## Expose bridge publicly

Use your preferred tunnel/reverse proxy (Cloudflare Tunnel, Caddy, Nginx, etc.) and TLS.

Recommended: allow only `POST /v1/codex/run` and `GET /health`, enforce token, and add IP restrictions if possible.
