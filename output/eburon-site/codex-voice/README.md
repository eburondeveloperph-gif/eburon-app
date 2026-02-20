# Codex Voice Frontend

This app provides a chat-style frontend that talks directly to local Codex CLI through a backend bridge.

## Run locally

```bash
cd /Users/master/all-claworks/output/eburon-site/codex-voice
node server.js
```

Open:

- `http://127.0.0.1:8787/`

## API

- `GET /api/health`
- `POST /api/codex/chat`

Example body:

```json
{
  "sessionId": "my-session",
  "message": "Review this repo and list top 3 risks."
}
```

## Environment variables

- `PORT` default: `8787`
- `HOST` default: `0.0.0.0`
- `CODEX_BIN` default: `codex`
- `CODEX_WORKSPACE` default: `/Users/master/all-claworks`
