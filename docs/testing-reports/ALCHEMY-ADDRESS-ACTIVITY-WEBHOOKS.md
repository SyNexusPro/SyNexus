# Alchemy Address Activity Webhooks — Titan AI

**Status:** implemented in repo (not deployed from this session)  
**Live trading:** off  
**Date:** 2026-12-08

## Exact HTTPS webhook URL (Alchemy dashboard)

```
https://www.synexus.pro/api/alchemy/webhook
```

Enter that URL as the webhook destination for each Address Activity webhook you create in Alchemy Notify.  
Local/dev override origin: `SYNEXUS_PUBLIC_ORIGIN` (defaults to `https://www.synexus.pro`).

## Watchlist API (Hera / Alexis)

- `GET/POST https://www.synexus.pro/api/alchemy/watchlist`
- Auth: `Authorization: Bearer <SYNEXUS_TITAN_API_KEY>`
- Hera MCP tool: `alchemy_watchlist` (`action`: `add` | `remove` | `status`)

Address add/remove syncs through Alchemy Notify `update-webhook-addresses` for every configured network webhook id (≤500 addresses per batch).

## Compatible networks (Address Activity)

| Network | Env webhook id |
| --- | --- |
| Ethereum Mainnet | `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET` |
| Base Mainnet | `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET` |
| Polygon Mainnet | `ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET` |
| Arbitrum One | `ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET` |
| Avalanche C-Chain | `ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET` |
| BNB Smart Chain | `ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET` |
| Ethereum Sepolia | `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_SEPOLIA` |
| Base Sepolia | `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_SEPOLIA` |

**Not wired here:** Solana (Helius whale webhooks), Bitcoin / Bitcoin Cash (UTXO), Optimism (excluded).

## Environment variables (auth + signing + webhook ids)

| Variable | Purpose |
| --- | --- |
| `ALCHEMY_WEBHOOK_SIGNING_KEY` | HMAC signing key from Alchemy webhook detail (required for receive) |
| `ALCHEMY_NOTIFY_AUTH_TOKEN` | Notify API auth token (`X-Alchemy-Token`) for watchlist sync |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET` | Webhook id for ETH mainnet |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET` | Webhook id for Base |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET` | Webhook id for Polygon |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET` | Webhook id for Arbitrum |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET` | Webhook id for Avalanche |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET` | Webhook id for BNB |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_SEPOLIA` | Webhook id for ETH Sepolia |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_SEPOLIA` | Webhook id for Base Sepolia |
| `SYNEXUS_PUBLIC_ORIGIN` | Public origin used when advertising the webhook URL |
| `SYNEXUS_TITAN_API_KEY` | Bearer key for `/api/alchemy/watchlist` (existing Titan partner key) |

Optional per-network signing override pattern: `ALCHEMY_WEBHOOK_SIGNING_KEY_<NETWORK>` (e.g. `ALCHEMY_WEBHOOK_SIGNING_KEY_ETH_MAINNET`).

## Security controls

1. **Signature verification** — HMAC-SHA256 over raw body vs `X-Alchemy-Signature` (`ALCHEMY_WEBHOOK_SIGNING_KEY`); fail closed if key missing.
2. **Deduplication** — stable `event_id` (`alchemy:<webhookId>:<uniqueId>`); unique primary key in Supabase.
3. **Rate limiting** — 120 POSTs / IP / minute (per isolate).
4. **Secure storage** — Supabase tables `alchemy_webhook_events` + `alchemy_watchlist_addresses` (RLS on, service-role only); memory fallback if DB unavailable.

## Owner checklist (no deploy from agent)

1. In Alchemy Notify, create Address Activity webhooks pointing at `https://www.synexus.pro/api/alchemy/webhook` for each EVM network above.
2. Copy signing key → `ALCHEMY_WEBHOOK_SIGNING_KEY`.
3. Copy Notify auth token → `ALCHEMY_NOTIFY_AUTH_TOKEN`.
4. Copy each webhook id into the matching `ALCHEMY_ADDRESS_WEBHOOK_ID_*` env var.
5. Apply migration `supabase/migrations/20261208_alchemy_address_activity.sql`.
6. Set the same vars on Vercel / production host, then deploy when you choose.
7. Confirm Base Sepolia is enabled on the Alchemy app if you want that testnet webhook.

## Preserve

Hera, Alexis, Titan intelligence, existing Helius Solana paths, Alchemy read-only RPC intel, and backups are unchanged. This stack is additive and read-only (no trading).
