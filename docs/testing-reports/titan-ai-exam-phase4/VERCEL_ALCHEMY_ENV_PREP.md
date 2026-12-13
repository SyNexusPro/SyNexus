# Vercel Alchemy environment preparation

**Do not deploy in this pass.** Owner adds secrets in the Vercel dashboard (or `vercel env add`) using **existing** Alchemy app credentials — no duplicate subscriptions.

## Required / recommended Production (+ Preview if you use preview APIs)

| Variable | Lane | Notes |
|---|---|---|
| `ALCHEMY_API_KEY` | — | Already on Vercel production |
| `ALCHEMY_ETH_RPC_URL` | mainnet | Add if not present (or rely on key-derived URL in code) |
| `ALCHEMY_SOLANA_RPC_URL` | mainnet | Already on Vercel; **Helius remains primary Solana** |
| `ALCHEMY_BASE_RPC_URL` | mainnet | Add |
| `ALCHEMY_POLYGON_RPC_URL` | mainnet | Add |
| `ALCHEMY_BNB_RPC_URL` | mainnet | Add |
| `ALCHEMY_AVALANCHE_RPC_URL` | mainnet | Add |
| `ALCHEMY_BITCOIN_RPC_URL` | mainnet | Add |
| `ALCHEMY_BITCOIN_CASH_RPC_URL` | mainnet | Add |
| `ALCHEMY_ARBITRUM_RPC_URL` | mainnet | Add |
| `ALCHEMY_ETH_SEPOLIA_RPC_URL` | testnet | Optional; keep isolated |
| `ALCHEMY_BASE_SEPOLIA_RPC_URL` | testnet | Optional; keep isolated |

## Explicitly excluded

- **Optimism** — do not add `ALCHEMY_OPTIMISM_*`

## Suggested CLI (owner-run; paste values when prompted)

```bash
cd /Users/chrisdebates/SyNexus
vercel env add ALCHEMY_ETH_RPC_URL production
vercel env add ALCHEMY_BASE_RPC_URL production
vercel env add ALCHEMY_POLYGON_RPC_URL production
vercel env add ALCHEMY_BNB_RPC_URL production
vercel env add ALCHEMY_AVALANCHE_RPC_URL production
vercel env add ALCHEMY_BITCOIN_RPC_URL production
vercel env add ALCHEMY_BITCOIN_CASH_RPC_URL production
vercel env add ALCHEMY_ARBITRUM_RPC_URL production
# optional testnets:
vercel env add ALCHEMY_ETH_SEPOLIA_RPC_URL production
vercel env add ALCHEMY_BASE_SEPOLIA_RPC_URL production
```

Sensitive values cannot be pulled back to local via CLI; keep `.env.local` as the local source of truth (gitignored).

## After adding

1. Redeploy only when you explicitly authorize a deploy.
2. Locally: `npm run alchemy:check`
3. Owner status: `GET /api/owner/alchemy?view=status` (authenticated)
