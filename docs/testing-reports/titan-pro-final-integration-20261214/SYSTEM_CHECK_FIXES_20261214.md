# System-check fixes applied (2026-12-14)

## Fixed in this pass
| Item | Action |
| --- | --- |
| `GOPLUS_API_SECRET` missing on Vercel Production | Synced from local `.env.local` as Production secret (value not logged) |
| Hera face preload leak | Prefetch `<link>` tags removed on HeraScreen unmount |
| Alexis paper cron too rare (1×/day) | `vercel.json` → every 15 minutes (`*/15 * * * *`) — needs merge/deploy to apply on prod |
| 24h paper desk | Local runner `scripts/alexis-paper-24h-run.mjs` armed; logs under `alexis-paper-24h/` |

## Still owner / external (not code)
| Item | Why |
| --- | --- |
| PR #5 merge | Needs second write-access Approve |
| Production SHA = merge tip | Blocked on merge |
| Apple codesigning identities | 0 identities on this Mac |
| TestFlight upload | Blocked on signing + merge |

## Alexis 24h modes (policy)
| Mode | Behavior |
| --- | --- |
| Paper spot trading | **ON** — simulated fills only, live hard-off |
| Copy trading | **OFF** — `copyTradingEnabled` stays false; desk does not place copy fills |
| Futures / perps | **Intel only** — Coinalyze funding/OI in macro note; no futures paper orders |
