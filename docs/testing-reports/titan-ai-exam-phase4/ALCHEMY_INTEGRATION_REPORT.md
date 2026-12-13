# Alchemy → Titan AI integration report

**Project:** `/Users/chrisdebates/SyNexus` (authoritative)  
**Backup vault:** untouched  
**Live trading / deploy / store submit:** not activated  
**Stopped for owner review.**

---

## Credential verification

| Location | `ALCHEMY_API_KEY` | `ALCHEMY_ETH_RPC_URL` | `ALCHEMY_SOLANA_RPC_URL` |
|---|---|---|---|
| Vercel `synexus` production | **Present** (sensitive) | **Missing** | **Present** (sensitive) |
| SyNexus `.env.local` | Missing | Missing | Missing |

`vercel env pull` / `vercel env run` **cannot** materialize sensitive production secrets on this machine (placeholders only). Local live probes are therefore **blocked** until you sync values yourself.

### Secure local sync (do not create a second Alchemy app)

1. Open [Vercel → synexus → Settings → Environment Variables](https://vercel.com).
2. Copy **existing** `ALCHEMY_API_KEY` into `/Users/chrisdebates/SyNexus/.env.local` (gitignored).
3. Optionally add:
   ```
   ALCHEMY_ETH_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/<same-key>
   ALCHEMY_BASE_RPC_URL=https://base-mainnet.g.alchemy.com/v2/<same-key>
   ```
   (Code already derives ETH/Base URLs from `ALCHEMY_API_KEY` when RPC URLs are absent.)
4. Copy existing `ALCHEMY_SOLANA_RPC_URL` if you want secondary Solana prep probes.
5. Run: `npm run alchemy:check`

Do **not** purchase a new Alchemy plan or regenerate keys unless the existing ones fail.

---

## What was implemented (server-only)

| Capability | Module / surface | Status |
|---|---|---|
| Ethereum intelligence | `lib/server/alchemy/client.ts` + `intelligence.ts` | **Code complete** |
| Wallet native + ERC-20 balances | `alchemy_getTokenBalances` / `eth_getBalance` | **Code complete** |
| Transaction history | `alchemy_getAssetTransfers` | **Code complete** |
| Token metadata | `alchemy_getTokenMetadata` | **Code complete** |
| NFT sample | `alchemy_getNfts` (graceful empty if unsupported) | **Code complete** |
| Multichain status | ETH + Base prep + Alchemy Solana secondary | **Code complete** |
| Solana primary | **Helius unchanged** | **Preserved** |
| Caching | 12s in-memory response cache | **Done** |
| Rate-limit protection | 40 req/min/network bucket + 429 handling | **Done** |
| Error recovery / redaction | Fail soft + key redaction | **Done** |
| Hera | Research market/history EVM path + `alchemy_intel` tool | **Wired** |
| Alexis | Briefing appends Alchemy wallet note when `0x` address present | **Wired** |
| SyNScan / gateway | EVM contracts → Alchemy metadata assist (fail-closed; not a buy clearance). Solana still GoPlus `buyGate` | **Wired** |
| Owner API | `GET /api/owner/alchemy` (status/wallet/transfers/nfts/token/probe) | **Wired** |
| Integration presence | Owner integrations + gateway credentials list Alchemy vars | **Wired** |

---

## Tests

| Suite | Result |
|---|---|
| `npm run test:alchemy` | **7/7 PASS** (mocked) |
| `npm run test:hera-upgrades` | **9/9 PASS** (includes `alchemy_intel`) |
| `npm run alchemy:check` (live) | **BLOCKED** — local Alchemy env missing |
| Hera/Alexis live chain accuracy vs Alchemy | **NOT RUN** (needs local sync or production runtime with Vercel secrets) |

---

## What works now vs missing

**Works (code path, unit-tested):**
- Central Alchemy client with ETH primary, Base prep, Solana secondary endpoint resolution
- Hera approved tool + research specialist EVM enrichment
- Alexis paper briefing EVM enrichment
- SyNScan gateway EVM metadata assist without granting buys
- Owner/status surfaces without exposing secrets

**Missing / owner actions:**
1. Sync `ALCHEMY_API_KEY` (and optional RPC URLs) into `.env.local` for local smoke
2. Optionally add `ALCHEMY_ETH_RPC_URL` on Vercel for explicit ETH URL (key alone is enough for code)
3. Confirm Base network is enabled on the Alchemy app if Base prep probes should succeed in prod
4. NFT method may vary by Alchemy plan — client returns `[]` on failure
5. Production live verification requires a future owner-authorized deploy/runtime with existing Vercel secrets (not done this session)

**Additional credentials required?**
- **No new subscriptions.** Reuse Vercel `ALCHEMY_API_KEY` / `ALCHEMY_SOLANA_RPC_URL`.
- Optional: set `ALCHEMY_ETH_RPC_URL` and `ALCHEMY_BASE_RPC_URL` to the same app’s network URLs for clarity.

---

## Preservation

- Helius remains primary Solana
- Live-trading lockdown unchanged
- No deploy, no store submit, no wallet signing, no broadcasts
- Backup vault not modified
- Hera/Alexis personalities and prior Titan work preserved

---

_Awaiting owner local credential sync + `npm run alchemy:check` results before claiming live Ethereum accuracy._
