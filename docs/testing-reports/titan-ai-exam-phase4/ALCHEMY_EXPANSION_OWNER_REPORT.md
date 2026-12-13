# Alchemy multi-network expansion — owner report

**Authoritative project:** `/Users/chrisdebates/SyNexus`  
**Backup vault:** untouched  
**Deploy / live trading / TestFlight submit:** not performed  
**Optimism:** excluded by policy  

Stopped for owner review.

---

## Environment

### `.env.local` (authoritative local)
| Variable | Local status |
|---|---|
| `ALCHEMY_API_KEY` | SET (not printed) |
| `ALCHEMY_ETH_RPC_URL` | SET |
| `ALCHEMY_SOLANA_RPC_URL` | SET |
| `ALCHEMY_BASE_RPC_URL` | SET |
| `ALCHEMY_POLYGON_RPC_URL` | SET |
| `ALCHEMY_BNB_RPC_URL` | SET |
| `ALCHEMY_AVALANCHE_RPC_URL` | SET |
| `ALCHEMY_BITCOIN_RPC_URL` | SET |
| `ALCHEMY_BITCOIN_CASH_RPC_URL` | SET |
| `ALCHEMY_ARBITRUM_RPC_URL` | SET |
| `ALCHEMY_ETH_SEPOLIA_RPC_URL` | EMPTY (probe still OK via key-derived host) |
| `ALCHEMY_BASE_SEPOLIA_RPC_URL` | EMPTY / network **not enabled** on Alchemy app |

Empty Optimism placeholder removed. No existing working values overwritten.

### Vercel production (names only)
Currently listed: `ALCHEMY_API_KEY`, `ALCHEMY_SOLANA_RPC_URL`.  
**Prep checklist (do not auto-deploy):** `docs/testing-reports/titan-ai-exam-phase4/VERCEL_ALCHEMY_ENV_PREP.md`  
Add the remaining RPC URL secrets from the same Alchemy app when you choose.

---

## What was built

| Area | Detail |
|---|---|
| Network registry | ETH, Base, Polygon, BNB, Avalanche, Arbitrum, Solana (secondary), Bitcoin, Bitcoin Cash, ETH Sepolia, Base Sepolia — **no Optimism** |
| Adapters | EVM shared · Solana secondary · separate UTXO (BTC/BCH) |
| Infra | Cache (12s), rate limits, endpoint failover (explicit URL → key-derived), usage counters |
| Isolation | `lane: mainnet \| testnet` on all probes/briefs |
| Hera | `alchemy_intel` tool + research EVM/UTXO enrichment |
| Alexis | Paper briefing Alchemy notes; live lockdown unchanged |
| SyNScan | Solana GoPlus unchanged; EVM metadata assist fail-closed |
| Owner API | `/api/owner/alchemy` multi-network status/wallet/transfers/nfts/token/probe/usage |
| Primary Solana | **Helius** preserved; Birdeye and other APIs untouched |

---

## Live smoke (`npm run alchemy:check`)

| Network | Result |
|---|---|
| eth-mainnet | **PASS** |
| base-mainnet | **PASS** |
| polygon-mainnet | **PASS** |
| bnb-mainnet | **PASS** |
| avalanche-mainnet | **PASS** |
| arbitrum-mainnet | **PASS** |
| solana-mainnet (Alchemy secondary) | **PASS** (Helius remains primary) |
| bitcoin-mainnet | **PASS** (probe) |
| bitcoin-cash-mainnet | **PASS** (probe) |
| eth-sepolia | **PASS** (derived; fill explicit URL when ready) |
| base-sepolia | **FAIL** — network not enabled on Alchemy app |

Evidence: `ALCHEMY_MULTINET_SMOKE.json` (app dashboard URLs redacted).

Unit tests: `test:alchemy` **9/9**, `test:hera-upgrades` **9/9**.

---

## API limitations observed / expected

- **Base Sepolia** must be enabled in the Alchemy dashboard before that endpoint works.
- **UTXO address balances** depend on Alchemy plan methods (`bb_getbalance` / equivalents); block-height probe works; balance methods may vary.
- **NFT JSON-RPC** may be empty on some networks/plans (graceful `[]`).
- **Alchemy Solana** is secondary only — wallet intel for Solana stays on **Helius** (+ Birdeye where keyed).
- Mainnet remains **read-only**; Alexis stays **paper**; no signing/broadcast.

---

## TestFlight readiness

**Not ready from Alchemy alone — and Alchemy does not unblock TestFlight.**

Still required (unchanged from Phase 4 store report): successful iOS archive/upload, Android keystore, owner mic matrix, etc. Alchemy is server-side intelligence only.

---

## Owner actions (optional)

1. Enable **Base Sepolia** in Alchemy (or leave unused).
2. Paste explicit `ALCHEMY_ETH_SEPOLIA_RPC_URL` / `ALCHEMY_BASE_SEPOLIA_RPC_URL` into `.env.local` when ready.
3. Add matching RPC URL secrets on Vercel using `VERCEL_ALCHEMY_ENV_PREP.md` (no deploy until you approve).
4. Re-run `npm run alchemy:check`.

---

_No deploy. No live trading. Backup vault preserved._
