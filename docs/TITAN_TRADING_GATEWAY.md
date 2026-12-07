# Titan AI Trading Gateway

Central trading connectivity for **Hera** and **Alexis**. Included with The Pantheon ($20/mo) — no separate bot subscription.

## Backup before this integration

See `Documents/SyNexus-Complete-Backup/backups/pre-titan-trading-gateway-*`.

## What was preserved

- Existing Alexis Trading Center, sessions, live gates, and Alexus engine link
- Jupiter `/api/trade/quote` + `/swap`
- SyNScan / buyGate screening
- Hera prompts, memory, tools, Academy lessons
- Owner Alexus credentials remain outside member sessions

## New surface

| Path | Role |
|---|---|
| `/trading-gateway` | Member UI (UV purple / black / white) |
| `/api/trading-gateway/*` | Discover, docs, compare, simulate, auth, owner proposals |
| `lib/server/tradingGateway/**` | Adapters + pipeline |

### Adapters (modular)

- `simulate` — default paper venue
- `jupiter` — official lite quote API (wraps existing path)
- `raydium` — discovery / simulate
- `uniswap` — catalogued; live unarmed
- `coinbase` — public prices + official OAuth when configured
- `kraken` — public prices; **discloses** member API-key limitation (no bypass)

### Security rules

- Platform secrets stay server-side (`credentials.ts` reports presence only)
- Wallet connect ≠ trading authorization (`memberAuth.ts`)
- SyNScan/buyGate runs before simulate buys (`synScanGate.ts` / Alexis screen)
- Live execution requires `TITAN_GATEWAY_LIVE_ENABLED` + `ALEXIS_LIVE_TRADING_ENABLED` + owner arming
- Integration changes: isolated sandbox test → owner approve → still no auto live deploy
- Emergency stop / revoke / expired auth suspend trading independently of the AI

### Hera

- Read-only tool: `gateway_status`
- Academy step routes members to `/trading-gateway`
- Guides setup in plain language; does not arm live trading
