# SyNexus environment cleanup and API connectivity audit

Date: 2026-12-10
Scope: active project `/Users/chrisdebates/SyNexus`
Secrets are omitted. Live trading remained disabled.

## Backups

- `.env-backups/cleanup-20261210T082415Z/` — pre-cleanup snapshot
- `.env-backups/cleanup-20261210T083027Z/.env.local` — snapshot after the newly saved Flux/Birdeye entries, before duplicate removal

## Duplicate variables resolved

`.env.local` had duplicate declarations after the new credentials were saved:

- `BIRDEYE_API_KEY` — older key failed `/defi/price` with HTTP 400. Newly saved key passed price and history. Older server duplicate removed. `VITE_BIRDEYE_API_KEY` held the older key and was cleared so the secret stays server-side.
- `FLUX_API_KEY` — identical duplicate removed; verified account key kept.
- `FLUX_RPC_URL` — later `https://eu.fluxrpc.com` verified with the account key. Stored with documented `?key=` authentication.
- `FLUX_SHIELD_KEY` — both Shield values authenticated. Newer Shield credential kept and stored as the key alone, matching FluxRPC docs.
- `FLUX_WEBSOCKET_URL` — stored URLs without a key failed to open. `wss://flux-api.flux.pro` failed even with the account key. Documented `wss://ws.eu.fluxrpc.com?key=<API-Key>` opened successfully and is the stored value.

After cleanup, `.env.local` has no duplicate keys.

## Environment conflicts corrected

- Local scripts now prefer `.env.local` over a stale process environment for Birdeye checks.
- Server Birdeye selection prefers `BIRDEYE_API_KEY` over `VITE_BIRDEYE_API_KEY`.
- FluxRPC client follows official auth: query `?key=` or raw `Authorization` header. Shield stays HTTP-only. WebSocket uses the account key.
- Vite loads `.env.local`. No `.env`, `.env.production`, or `.env.development` files are present to override it.
- `.env.phase5.local`, `.env.vercel.pull`, and `.env.vercel.sync` remain as snapshots. Placeholder values are ignored by verification loaders. They are not deleted.
- Private Flux, Birdeye, and other server secrets were not found in the production client bundle.

## Flux authentication

Official docs: https://fluxrpc.com/docs/getting-started

- HTTP RPC accepts the API key as `?key=` or as the raw `Authorization` header.
- A bare RPC host without an embedded key authenticates only when the key is supplied separately.
- Shield keys authenticate HTTP at a Shield host and must be the key alone, not a URL.
- WebSocket authentication uses the account API key, not the Shield key.

## API connections passing

- Birdeye price and history
- FluxRPC `getSlot`
- Flux Shield `getSlot`
- Flux WebSocket open
- Alchemy Ethereum, BNB, Solana, Base, Polygon, Avalanche, Arbitrum, Optimism (read-only; product still excludes Optimism), Ethereum Sepolia, Base Sepolia, Bitcoin, Bitcoin Cash
- Alchemy Notify webhook list (3 webhooks)
- RugCheck, Jupiter quote, CoinGecko, GoPlus, Supabase auth health, OpenAI models, Langfuse health
- Hera market reading and research sources
- Alexis paper briefing with live execution locked

## API connections failing

- DexScreener direct probe: HTTP 429 rate limit. Hera market reading still returned DexScreener data during the paper probe.
- Helius `getHealth`: HTTP 429, response body `max usage reached`.
- Supabase service role admin read: HTTP 401. Local `SUPABASE_SERVICE_ROLE_KEY` is not a JWT or `sb_secret_` key.
- Gemini: `GEMINI_API_KEY` / `Gemini_API_Key` empty locally.
- Nansen: `NANSEN_API_KEY` empty locally.
- ElevenLabs, VAPID, and cron secret are empty locally and were not called.

## Production build

`npm run build` (`tsc -b && vite build`) completed successfully. Chunk-size warnings only.

## Remaining TestFlight blockers

- `ios/App/Team.xcconfig` has an empty `APPLE_DEVELOPMENT_TEAM`.
- This Mac has no Apple Development or Distribution signing identity.
- The iOS shell loads `https://www.synexus.pro`. Production has not been redeployed with the repaired local configuration.
- Helius quota exhaustion and the invalid local Supabase service-role credential remain unresolved without replacement credentials.
