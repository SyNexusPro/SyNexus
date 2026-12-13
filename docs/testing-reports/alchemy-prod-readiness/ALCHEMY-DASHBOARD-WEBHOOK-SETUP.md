# Alchemy Address Activity — shared webhook setup (manual)

**Webhook URL (exact):** `https://www.synexus.pro/api/alchemy/webhook`  
**Model:** one shared webhook **per network** for all SyNexus members (Notify API updates the address list). Do **not** create a webhook per wallet.

> Production currently returns **HTTP 404** for this path until you authorize a deploy that includes the Alchemy routes.

## Values you must obtain (names only)

### Required for production realtime

| Env var | Where in Alchemy |
| --- | --- |
| `ALCHEMY_NOTIFY_AUTH_TOKEN` | Notify / Dashboard → Auth token for Notify API (`X-Alchemy-Token`) |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_MAINNET` | Webhook detail → Webhook ID (Ethereum) |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_MAINNET` | Base |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_POLYGON_MAINNET` | Polygon |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ARBITRUM_MAINNET` | Arbitrum |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_AVALANCHE_MAINNET` | Avalanche |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BNB_MAINNET` | BNB Smart Chain |
| `ALCHEMY_WEBHOOK_SIGNING_KEY` | Prefer one shared signing key if Alchemy uses the same key for all; else use per-network keys below |

### Network-specific signing keys (when Alchemy shows a distinct key per webhook)

| Env var |
| --- |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_ETH_MAINNET` |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_BASE_MAINNET` |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_POLYGON_MAINNET` |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_ARBITRUM_MAINNET` |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_AVALANCHE_MAINNET` |
| `ALCHEMY_WEBHOOK_SIGNING_KEY_BNB_MAINNET` |

SyNexus verifies `X-Alchemy-Signature` with the network-specific key when present, otherwise `ALCHEMY_WEBHOOK_SIGNING_KEY`.

### Optional testnet

| Env var |
| --- |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_ETH_SEPOLIA` |
| `ALCHEMY_ADDRESS_WEBHOOK_ID_BASE_SEPOLIA` |
| matching `ALCHEMY_WEBHOOK_SIGNING_KEY_*` if distinct |

## Step-by-step (Alchemy dashboard)

1. Open [Alchemy Dashboard](https://dashboard.alchemy.com/) → your SyNexus app.
2. Go to **Data / Notify / Webhooks**.
3. For **each** production network (ETH, Base, Polygon, Arbitrum, Avalanche, BNB):
   1. **Create webhook** → type **Address Activity**.
   2. Network = that chain (not Optimism).
   3. Webhook URL = `https://www.synexus.pro/api/alchemy/webhook` (exact).
   4. Save.
   5. Open webhook detail → copy **Webhook ID** → paste into the matching `ALCHEMY_ADDRESS_WEBHOOK_ID_*`.
   6. Copy **Signing Key** → either set shared `ALCHEMY_WEBHOOK_SIGNING_KEY` (if identical) or the network-specific `ALCHEMY_WEBHOOK_SIGNING_KEY_*`.
4. Copy **Notify Auth Token** → `ALCHEMY_NOTIFY_AUTH_TOKEN`.
5. Set the same vars in **local `.env.local`** and **Vercel Production** (do not create duplicate Alchemy apps/keys).
6. After deploy approval, confirm POST to the URL returns signature errors (401/503) rather than 404.
7. Members connect wallets → SyNexus calls Notify `update-webhook-addresses` on these **shared** webhook IDs.

## Not configured here

- Solana → Helius whale webhooks (primary)
- Bitcoin / Bitcoin Cash → no Address Activity; BCH currently **disabled** until a verified BCH RPC URL is provided
- Optimism → excluded
