# OpenMax Codex Voice (Direct Mode)

Live URL:
- https://eburon.ai/codex-voice/

## Architecture

Direct path:
1. UI sends text/voice transcript to `api/codex.php`.
2. EU host calls a Codex bridge endpoint (`/v1/codex/run`).
3. Bridge runs authenticated `codex exec` on the bridge machine.
4. Reply + task events are returned to the UI task log.

Bridge-required mode:
- If `CODEX_BRIDGE_URL` (or `/home/u420196963/.codex_bridge_url`) is set, bridge mode is required by default.
- If bridge is down, `api/codex.php` now fails fast and reports bridge diagnostics.
- Local slow fallback can be re-enabled by setting `CODEX_BRIDGE_REQUIRED=0`.

## Required files on EU host

```bash
echo 'https://YOUR-BRIDGE-DOMAIN' > /home/u420196963/.codex_bridge_url
echo 'YOUR_BRIDGE_TOKEN' > /home/u420196963/.codex_bridge_token
echo '1' > /home/u420196963/.codex_bridge_required
chmod 600 /home/u420196963/.codex_bridge_url /home/u420196963/.codex_bridge_token /home/u420196963/.codex_bridge_required
```

## Health check

Endpoint:
- `https://eburon.ai/codex-voice/api/health.php`

Key fields:
- `activeBackend`: `codex-bridge`, `codex-cli`, or `none`
- `codexBridgeConfigured`
- `codexBridgeReachable`
- `codexBridgeRequired`
- `codexBridgeError`

## Bridge service

Bridge source:
- `/Users/master/all-claworks/output/eburon-site/codex-bridge/server.js`

Start locally (machine with working Codex auth):

```bash
cd /Users/master/all-claworks/output/eburon-site/codex-bridge
BRIDGE_HOST=127.0.0.1 \
BRIDGE_PORT=3307 \
BRIDGE_TOKEN='replace-with-strong-token' \
CODEX_BIN='/Applications/Codex.app/Contents/Resources/codex' \
CODEX_WORKSPACE='/Users/master/all-claworks' \
node server.js
```

Expose it through a secure tunnel/reverse proxy and put that URL in `/home/u420196963/.codex_bridge_url`.

## UI behavior

- `/openmax` is the primary command.
- `/codex` is an alias.
- Plain text auto-routes to `/openmax`.
- Task logs now include:
  - active backend transitions
  - bridge health changes
  - Codex thread id/events/usage
  - bridge errors when direct path fails

## Voice transcription

- `api/transcribe.php` supports Deepgram/OpenAI transcription.
- Voice flow: `Start Recording -> Transcribe -> auto-send to OpenMax`.
