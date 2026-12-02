# Cursor live data (read-only)

Gives Cursor authenticated access to SyNexus state so the agent does not have to infer.

## What you get

| Endpoint | Purpose |
| --- | --- |
| `GET /api/cursor/events` | State-change feed (`auth.*`, `academy.*`, `api.error`, …) |
| `GET /api/cursor/users` | Hashed recent users (no emails) |
| `GET /api/cursor/sessions` | Recent session/auth markers |
| `GET /api/cursor/content` | CrYpt Academy / community counts |
| `GET /api/cursor/errors` | Recent `api.error` events |
| `POST /api/cursor/mcp` | MCP tools wrapping the same reads |

All routes require:

```http
Authorization: Bearer <CURSOR_READ_TOKEN>
```

`CURSOR_READ_TOKEN` must be at least 32 characters. If unset, routes return `503 cursor_auth_unconfigured`.

## 1. Create the token (local)

In your SyNexus `.env` / `.env.local` (server only — never `VITE_`):

```bash
CURSOR_READ_TOKEN=replace-with-a-long-random-secret-at-least-32-chars
```

Restart `npm run dev`.

## 2. Smoke-test

```bash
curl -s http://localhost:5173/api/cursor/events \
  -H "Authorization: Bearer $CURSOR_READ_TOKEN" | jq .

curl -s http://localhost:5173/api/cursor/content \
  -H "Authorization: Bearer $CURSOR_READ_TOKEN" | jq .
```

## 3. Connect Cursor MCP

Add to `~/.cursor/mcp.json` (keep your other servers):

```json
{
  "mcpServers": {
    "synexus-live": {
      "url": "http://127.0.0.1:5173/api/cursor/mcp",
      "headers": {
        "Authorization": "Bearer replace-with-a-long-random-secret-at-least-32-chars"
      }
    }
  }
}
```

Restart Cursor. In chat, ask:

> Use synexus_events and synexus_content and summarize live SyNexus state.

For production later, point `url` at `https://www.synexus.pro/api/cursor/mcp` and set the same `CURSOR_READ_TOKEN` in Vercel. Do not deploy until you ask.

## Privacy

- No passwords, refresh tokens, recovery phrases, or service-role keys
- User ids are hashed; emails are withheld
- Content endpoints return counts, not post bodies or lesson scripts
- Events are process-local until we add a durable table

## Code upgrades vs live data

- **Code** (CrYpt Academy, Pulse, voice, …) lives in this repo. Cursor already sees it on disk.
- **Live data** needs this surface + MCP config above.
- Commit / push / deploy only when you ask.
