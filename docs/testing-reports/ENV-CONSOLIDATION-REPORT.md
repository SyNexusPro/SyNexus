# ENV Consolidation Report — SyNexus (Titan AI)

- Safe stamp: `20261209T231550Z-safe`
- Prior full inventory backup: `.env-backups/consolidation-20261209T231337Z/` (83 files; originals untouched)
- Active project: `/Users/chrisdebates/SyNexus`
- Vercel: synexus / prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4 → https://www.synexus.pro
- GitHub: https://github.com/SyNexusPro/SyNexus.git (`feature/alexis-titan-myrmidon-integration`)
- Apple: Capacitor appId `com.synexus.app`, iOS App present
- **Master file:** `/Users/chrisdebates/SyNexus/.env.local`
- No original ENV files deleted

## Method
- Restored master after rejecting a wholesale Alexus-engine import (trading bot keys blocked).
- Merged only SyNexus project / backup `.env*` sources + allowlisted shared provider keys.
- Alexus `~/Alexus/.env` remains an intentional separate configuration.
- Never replaced a valid key with empty/`[SENSITIVE]`.

## Master summary
- Total keys: 104
- Set (non-empty): 62
- Empty placeholders: 42
- Duplicate declarations: none
- Filled empty slots from secondary sources: 6
- Conflicts (kept master; ask to switch): 31
- Blocked Alexus/trading keys stripped if present: none

## Filled (names only)
- `SUPABASE_SERVICE_ROLE_KEY` ← `/Users/chrisdebates/Documents/SyNexus-Complete-Backup/backups/pre-consolidation-20261207-064551/master-working-tree/.env.local`
- `SYNEXUS_TITAN_API_URL` ← `/Users/chrisdebates/Alexus/.env`
- `HERA_BASE_URL` ← `/Users/chrisdebates/Alexus/.env`
- `HERA_INGEST_URL` ← `/Users/chrisdebates/Alexus/.env`
- `HERA_INGEST_TOKEN` ← `/Users/chrisdebates/Alexus/.env`
- `JUPITER_API_KEY` ← `/Users/chrisdebates/Alexus/.env`

## Conflicts — please choose if you want the other value
Format: reply with `USE other for KEY` or `KEEP master for KEY`.
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.phase5.local`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=8608c6ebcbf1 (`/Users/chrisdebates/SyNexus/.env.phase5.local`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/.env.phase5.local`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.phase5.local`)
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/docs/testing-reports/env-sync-backups/20261209T224001Z/.env.phase5.local.bak`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=8608c6ebcbf1 (`/Users/chrisdebates/SyNexus/docs/testing-reports/env-sync-backups/20261209T224001Z/.env.phase5.local.bak`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/docs/testing-reports/env-sync-backups/20261209T224001Z/.env.phase5.local.bak`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/docs/testing-reports/env-sync-backups/20261209T224001Z/.env.phase5.local.bak`)
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.vercel.pull`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=a198369edaa7 (`/Users/chrisdebates/SyNexus/.env.vercel.pull`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/.env.vercel.pull`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.vercel.pull`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=60d77c5efe58 (`/Users/chrisdebates/Documents/SyNexus-Complete-Backup/.env.local`)
- `HERA_OPENAI_MODEL`: kept len=11 fp=495a09eb2ce4 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=6 fp=a2a69af70d1b (`/Users/chrisdebates/Documents/SyNexus-Complete-Backup/backups/pre-consolidation-20261207-064551/master-working-tree/.env.local`)
- `OPENAI_MODEL_PRO`: kept len=11 fp=495a09eb2ce4 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=6 fp=a2a69af70d1b (`/Users/chrisdebates/Documents/SyNexus-Complete-Backup/backups/pre-consolidation-20261207-064551/master-working-tree/.env.local`)
- `HERA_OPENAI_MODEL`: kept len=11 fp=495a09eb2ce4 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=6 fp=a2a69af70d1b (`/Users/chrisdebates/Documents/SyNexus-Complete-Backup/backups/pre-titan-trading-gateway-20261206-202202/.env.local`)
- `OPENAI_MODEL_PRO`: kept len=11 fp=495a09eb2ce4 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=6 fp=a2a69af70d1b (`/Users/chrisdebates/Documents/SyNexus-Complete-Backup/backups/pre-titan-trading-gateway-20261206-202202/.env.local`)
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.vercel.sync`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=ea104b41a547 (`/Users/chrisdebates/SyNexus/.env.vercel.sync`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/.env.vercel.sync`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env.vercel.sync`)
- `LANGFUSE_HOST`: kept len=29 fp=d3e32873e699 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=26 fp=d7ff88f8ed48 (`/Users/chrisdebates/Alexus/.env`)
- `OPENAI_API_KEY`: kept len=164 fp=994c9fef9b33 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=164 fp=a91d65987cc1 (`/Users/chrisdebates/Alexus/.env`)
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.sync.bak`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=ea104b41a547 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.sync.bak`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.sync.bak`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.sync.bak`)
- `SUPABASE_ANON_KEY`: kept len=36 fp=2f502f7c5273 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.pull.bak`)
- `VERCEL_OIDC_TOKEN`: kept len=1266 fp=56455ce985e8 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=1266 fp=a198369edaa7 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.pull.bak`)
- `VITE_COMMUNITY_ENABLED`: kept len=4 fp=b5bea41b6c62 (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=5 fp=fcbcf165908d (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.pull.bak`)
- `VITE_SUPABASE_ANON_KEY`: kept len=46 fp=6a079e6a5c8f (`/Users/chrisdebates/SyNexus/.env.local`) vs other len=208 fp=8fd926703d50 (`/Users/chrisdebates/SyNexus/.env-backups/20261209T224251Z/.env.vercel.pull.bak`)

## Capitalization variants
- {'GEMINI_API_KEY': ['GEMINI_API_KEY', 'Gemini_API_Key']}

## Still missing (paste into master)
- `NANSEN_API_KEY`
- `FLUX_RPC_URL`
- `FLUX_SHIELD_KEY`
- `Gemini_API_Key`
- `GEMINI_API_KEY`
- `RUGCHECK_API_KEY`
- `COINGECKO_API_KEY`
- `SUPABASE_SECRET_KEY`
- `CRON_SECRET`
- `VAPID_PRIVATE_KEY`
- `ELEVENLABS_API_KEY`

## Separate configs preserved
- `.env.vercel.sync` — production Vercel pull reference
- `.env.phase5.local` — phase5 testing
- `.env.vercel.pull` / `.env.store-access` / `.env.example`
- `~/Alexus/.env` — Alexus engine (not merged wholesale)
- `Documents/SyNexus-Complete-Backup/.env.local` — vault copy

## Safety
- ALEXIS_LIVE_TRADING_ENABLED=false
- TITAN_GATEWAY_LIVE_ENABLED=false
- VITE_TRADING_ENABLED=false
- Live trading / GMGN private keys NOT imported into SyNexus master
- `.env*` gitignored

## Read-only connectivity (post-consolidation)
- Vite :5173 → HTTP 200
- DexScreener smoke → 11 PASS / 0 FAIL
- Birdeye history smoke → PASS
- Phase5 providers → PASS 7 / QUOTA 2 / NOT_CONFIGURED 6 (Nansen, Flux, Gemini)
- Alexis lockdown → hardOff=true mayExecute=false
- RugCheck public → PASS (key optional)
- SyncScan/SyNScan → uses RugCheck + Helius + Birdeye + DexScreener env names above

## Open master for paste
- `/Users/chrisdebates/SyNexus/.env.local`
