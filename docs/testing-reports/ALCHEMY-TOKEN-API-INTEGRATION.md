# Alchemy Token API + multi-chain integration (Titan AI)

**Date:** 2026-12-08  
**Repo:** `/Users/chrisdebates/SyNexus` (additive; no separate project)  
**Live trading:** off  
**Product note:** “SyncScan” in external wording maps to **SyNScan**.

## What changed

### Server (Alchemy Token / Transfers / routing)

| Path | Role |
| --- | --- |
| `lib/server/alchemy/client.ts` | Token balances, metadata, NFTs, bidirectional transfers, cache, rate limit, endpoint failover |
| `lib/server/alchemy/portfolio.ts` | Enriched portfolio (balances + metadata sample + history) |
| `lib/server/alchemy/providerRouter.ts` | Intelligent provider selection (Helius/Birdeye/Alchemy) |
| `lib/server/alchemy/intelligence.ts` | Hera/Alexis briefs use portfolio + router |
| `lib/server/alchemy/webhooks/*` | Real-time Address Activity (prior pass; preserved) |
| `api/_routes/alchemy/wallet.ts` | `GET /api/alchemy/wallet` server proxy (no key leakage) |
| `api/_routes/alchemy/webhook.ts` / `watchlist.ts` | Realtime + watchlist management |
| `api/_routes/owner/alchemy.ts` | Owner diagnostics |
| `lib/server/tradingGateway/synScanGate.ts` | SyNScan EVM metadata assist via Alchemy |
| `lib/server/hera/approvedTools.ts` | `alchemy_intel` + `alchemy_watchlist` |
| `lib/server/alexis/intelligence.ts` | EVM addresses → Alchemy brief |

### Frontend (key never exposed)

| Path | Role |
| --- | --- |
| `src/lib/alchemyWalletClient.ts` | Calls `/api/alchemy/wallet` only |
| `src/components/MultiChainAlchemyPanel.tsx` | Wallet dashboard multi-chain Token API panel |
| `src/pages/ConnectWallet.tsx` | Embeds multi-chain panel (Solana remains primary) |
| `src/components/ShouldIBuyPanel.tsx` | SyNScan: `0x` contracts → Alchemy metadata assist |

## Behavior

- **Token balances + metadata:** `alchemy_getTokenBalances` + `alchemy_getTokenMetadata` (enriched portfolio).
- **Wallet monitoring + tx history:** transfers (from + to), Address Activity webhooks + watchlist API.
- **Realtime:** Alchemy Address Activity where webhook IDs configured; Solana remains Helius whale webhooks.
- **Networks:** ETH, Base, Polygon, BNB, Avalanche, Arbitrum, BTC, BCH, Sepolia/Base Sepolia; **Optimism excluded**; Solana primary = Helius.
- **Provider selection / cache / rate limit / failover:** `providerRouter` + client cache (12s) + per-network rate buckets + explicit URL → derived key URL failover.
- **Noncustodial:** public addresses only; no signing; no custody.
- **Secrets:** `ALCHEMY_API_KEY` server-only (no `VITE_ALCHEMY_*`).

## Tests run

```
npm run test:alchemy
```

Includes client, webhook signature/dedupe, provider router, Solana refuse-through-Alchemy, key redaction, cache performance, routing snapshot secret scrub.

Also: `lib/server/hera/upgrades.test.ts` (approved tools list).

## Environment variables

### Required for Token API reads

- `ALCHEMY_API_KEY` — server only  
- and/or per-network: `ALCHEMY_ETH_RPC_URL`, `ALCHEMY_BASE_RPC_URL`, `ALCHEMY_POLYGON_RPC_URL`, `ALCHEMY_BNB_RPC_URL`, `ALCHEMY_AVALANCHE_RPC_URL`, `ALCHEMY_ARBITRUM_RPC_URL`, `ALCHEMY_BITCOIN_RPC_URL`, `ALCHEMY_BITCOIN_CASH_RPC_URL`, `ALCHEMY_ETH_SEPOLIA_RPC_URL`, `ALCHEMY_BASE_SEPOLIA_RPC_URL`  
- `ALCHEMY_SOLANA_RPC_URL` — secondary only  

### Solana primary (preserve)

- Helius keys (existing)  
- `VITE_BIRDEYE_API_KEY` — existing market overlays (client); not replaced  

### Realtime / watchlist (optional until dashboard filled)

- `ALCHEMY_WEBHOOK_SIGNING_KEY`  
- `ALCHEMY_NOTIFY_AUTH_TOKEN`  
- `ALCHEMY_ADDRESS_WEBHOOK_ID_*` (per network)  
- `SYNEXUS_TITAN_API_KEY` — watchlist / Hera partner auth  
- `SYNEXUS_PUBLIC_ORIGIN`  

### Missing until you fill them

Webhook signing key, Notify token, and per-network Address Activity webhook IDs remain empty placeholders until Alchemy dashboard setup. Base Sepolia may need enabling on the Alchemy app.

## Remaining issues / blockers

1. Production deploy + Vercel env sync not performed in this session.  
2. Supabase migration `20261208_alchemy_address_activity.sql` must be applied for durable webhook storage.  
3. UTXO balance methods vary by Alchemy plan — soft-fail with note.  
4. SyNScan EVM path is **metadata assist only** (not GoPlus-equivalent clearance).  
5. No Optimism support (by design).

## Preserved

Hera, Alexis, Titan, Helius Solana, Birdeye market data, existing wallet Solana flows, backups, and prior Alchemy intel/webhook work were not deleted.
