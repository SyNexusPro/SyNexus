# Alexis integration

The existing Alexus trading engine lives at `~/Alexus` (copied from USB `The Alexus Project`) and is linked as `vendor/alexus-engine` (gitignored). Do not rewrite `src/engine.ts` or the risk/execution modules there.

## Member surface (SyNexus)

- Route: `/alexis` — Alexis Trading Center; setup at `/alexis/setup`
- APIs: `/api/alexis/*` — Pantheon or owner only (`resolveMembership`)
- Included at no extra charge for Pantheon ($20) and authorized owner accounts
- Feature flag: `ALEXIS_PANTHEON_ENABLED` defaults **on** for paper/simulation; set `false` to hide member access
- Modes: paper and approval. Automated mode is coerced to paper under Olympus hard lockdown
- **Live trading:** `ALEXIS_LIVE_EXECUTION_HARD_OFF` — env flags cannot arm real fills, signing, or broadcast
- Never stores customer seed phrases or private keys
- Owner bot process (`~/Alexus`) stays isolated from member session state
- Shared venue layer: Titan AI Trading Gateway at `/trading-gateway` (see `docs/TITAN_TRADING_GATEWAY.md`)
- Alexis risk screens call SyNScan/buyGate before paper/approval fills

## Phase 3/4 APIs

Registered in both Vite and production `api/gateway.ts`:

`/session`, `/config`, `/control`, `/screen`, `/legion`, `/workers`, `/lockdown`, `/specialists`, `/sandbox`, `/briefing`, `/paper`, `/a2a`, `/observability`, `/memory`, `/learn`

## Owner restore

See `~/Alexus-credentials/RESTORE.md`. Keep `pause.switch` and `EXECUTION_VENUE=synexus` until a future owner-authorized live phase.
