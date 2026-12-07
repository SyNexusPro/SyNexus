# Alexis integration

The existing Alexus trading engine lives at `~/Alexus` (copied from USB `The Alexus Project`) and is linked as `vendor/alexus-engine` (gitignored). Do not rewrite `src/engine.ts` or the risk/execution modules there.

## Member surface (SyNexus)

- Route: `/alexis` — Alexis Trading Center
- APIs: `/api/alexis/*` — Pantheon or owner only (`resolveMembership`)
- Included at no extra charge for Pantheon ($20) and authorized owner accounts
- Modes: paper, approval, automated (automated stays blocked unless `ALEXIS_LIVE_TRADING_ENABLED=true`)
- Never stores customer seed phrases or private keys
- Owner bot process (`~/Alexus`) stays isolated from member session state
- Shared venue layer: Titan AI Trading Gateway at `/trading-gateway` (see `docs/TITAN_TRADING_GATEWAY.md`)
- Alexis risk screens now call SyNScan/buyGate before paper/approval fills

## Owner restore

See `~/Alexus-credentials/RESTORE.md`. Keep `pause.switch` and `EXECUTION_VENUE=synexus` until live venue routing is verified.
