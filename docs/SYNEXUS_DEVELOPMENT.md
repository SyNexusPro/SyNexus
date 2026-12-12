# SyNexus development map

This is the map for future sessions. It describes the app as it stood on 1 Dec 2026. It is not a permission to deploy.

## Architecture

The member app is Vite, React 19, and TypeScript. Capacitor packages the same build for Android and iOS. Vercel serves the site and routes `/api/*` through `api/gateway.ts`. Supabase holds auth, the membership ledger, community data, and Hera memory.

Hera is the only member-facing intelligence. Titan chat is her reasoning path. Three LangChain readers in `lib/server/hera/researchAgents.ts` summarize notes they are given. They do not trade. The MCP endpoint in `lib/server/hera/mcpServer.ts` exposes only the tools in `approvedTools.ts`: venue desk, Alexus learning status, a Jupiter quote compared with a published fee schedule, and memory search.

## Brand and safety

Colors are ultraviolet `#8B00FF`, black `#000000`, white `#FFFFFF`, and silver `#C0C0C0`. Green and red are for price and risk. Hera's face stays the approved portrait.

Missing market or security fields say Unavailable. A finished scan is not proof a token is safe. Tutorial flows never send a transaction and never ask for a recovery phrase. The trade screen stays off unless `VITE_TRADING_ENABLED` is set. Alexis Trading Center (`/alexis`) is included for Pantheon members; live automated fills stay gated by `ALEXIS_LIVE_TRADING_ENABLED`. The preserved engine lives at `~/Alexus` / `vendor/alexus-engine` (gitignored). Alexus learning ingest remains a read-only Hera watch channel.

Membership is the Supabase ledger. Tiers are free, Next Level, and Pantheon, with a 30-day complimentary trial. Do not restore card or store billing.

## Integrations already present

| Need | Provider | Secret |
| --- | --- | --- |
| Auth and data | Supabase | URL and anon key on the client. Service role on the server only. |
| Chain reads | Helius | `HELIUS_API_KEY` on the server |
| Pairs and candles | DexScreener, GeckoTerminal | Public |
| Extra prices | Birdeye | `VITE_BIRDEYE_API_KEY` only if set |
| Quotes | Jupiter | Public lite quote. Paid key is optional. |
| SyN Wallet | Reown AppKit + WalletConnect | `VITE_WALLETCONNECT_PROJECT_ID`. External wallets only — no embedded/email custody. |
| Token security | GoPlus | Public. App key is optional. |
| Broad prices | CoinGecko | Public. `COINGECKO_API_KEY` optional on server (demo/pro). |
| Pulse minute prices | Binance public tickers + Jupiter SOL | No key. Served at `/api/markets/pulse`. |
| Voice | OpenAI Realtime, ElevenLabs if keyed | Server keys |
| Hosting | Vercel | Project env, not the phone app |

Holder distribution, a dedicated honeypot verdict, and developer-wallet activity are missing when those feeds do not return them.

## Tools reviewed and not installed

GMGN skills were reviewed from the public repository. Query skills can help later behind `GMGN_API_KEY`. `gmgn-swap` and `gmgn-token-buy` submit orders and stay out. `GMGN_PRIVATE_KEY` is a request-signing key and does not belong in this app.

CrewAI, LangGraph, AutoGen, Flowise, and Dify would create a second orchestrator. They stay out. Lovable, Bolt, v0, and Replit would create a second app. UI kits that assume Tailwind would replace the current CSS. NVIDIA ACE, Spline, and a Three.js mesh would replace Hera's face. `three` is already a dependency and no screen imports it.

Playwright, Semgrep, Sentry, OpenRouter, Tavily, n8n, Langfuse, Upstash, and Qdrant are useful later. Each paid account waits for approval. The full review is in the Titan capability expansion canvas.

## Cursor live data

Read-only Cursor surface (events, users, sessions, content, errors + MCP) lives at `/api/cursor/*` behind `CURSOR_READ_TOKEN`. Setup: `docs/CURSOR_LIVE_DATA.md`. Does not trade or expose secrets.

## Deploy and data

Do not deploy, push, or apply a migration unless the owner asks. `supabase/migrations/202612010001_hera_academy.sql` is written and not confirmed on the hosted database. Until it is applied, CrYpt Academy progress stays in the browser. After it is applied, signed-in members merge local and remote `hera_academy_progress` rows. Hera remains the sole CrYpt Academy instructor; Markets, Security, Product, and Risk specialists prepare notes under her and have no separate face or voice.

Changes that affect money, membership, or production go through an isolated branch and a reviewed pull request.
