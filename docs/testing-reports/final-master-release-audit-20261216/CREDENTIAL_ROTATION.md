# Safe credential rotation instructions

**Date:** 2026-12-16  
**Constraint:** Do not disrupt production web, companion OTA, or the active Alexis 24h paper runner.  
**Live trading:** remains hard-off. Do **not** place live keys into Alexis paths.

This document never prints secret values. Rotate by name only.

---

## Safe order (recommended)

1. Rotate **non-runtime** / rarely used keys first (historical Stripe test, unused GMGN, old backup copies).
2. Rotate **provider** keys with dual-key overlap (create new → add to Vercel Preview → verify → Production → revoke old).
3. Rotate **session / cron / ingest** secrets during a quiet window; restart only serverless cold starts (no paper kill).
4. Rotate **Supabase service role / JWT** last and only with a planned maintenance window (breaks server until env updated).

**Do not** restart or kill `scripts/alexis-paper-24h-run.mjs` during rotation. Paper uses in-process env already loaded; provider credit fixes can wait until the run ends (~2026-12-17T09:23Z).

---

## Owner action required (rotate)

| Priority | Credential (name only) | Where | Why | Disrupt risk |
| --- | --- | --- | --- | --- |
| P0 | Historical Stripe `sk_test_…` (if ever real) | Stripe dashboard + git history | Gitleaks historical hit | None if unused |
| P0 | Any key that ever lived in committed `.env` or plaintext `.env-backups` | Provider consoles | Local disk / history exposure class | Low if dual-key |
| P1 | `HELIUS_API_KEY` | Helius dashboard → Vercel + `.env.local` | Live probe **429 max usage** | Medium — SynScan/Hera RPC degrade until new key live |
| P1 | `NANSEN_API_KEY` | Nansen → Vercel + local | Probe **403 insufficient credits** | Low — intel optional |
| P1 | `SANTIMENT_API_KEY` | Santiment → Vercel + local | Probe **429** | Low — intel optional |
| P2 | `OPENAI_API_KEY` | OpenAI → Vercel Production/Preview + local | Voice / exam / Hera | High briefly — rotate with dual key |
| P2 | `TURNSTILE_SECRET_KEY` + `VITE_TURNSTILE_SITE_KEY` | Cloudflare Turnstile | Pair rotate; redeploy client for site key | Medium — auth captcha |
| P2 | `SUPABASE_SERVICE_ROLE_KEY`, JWT secret, anon if leaked | Supabase dashboard | Service role is god-mode | **High** — plan window |
| P2 | `CRON_SECRET`, `HERA_INGEST_TOKEN`, `TITAN_EVENT_SECRET` | Vercel | Cron / ingest auth | Medium |
| P3 | `BIRDEYE_API_KEY`, `GOPLUS_API_KEY`, `PYTH_API_KEY` / `PYTH_BEARER_TOKEN` | Provider consoles | Hygiene | Low |
| P3 | `ALCHEMY_*` Solana URL keys | Alchemy | Hygiene | Low |
| P3 | `SYNEXUS_OWNER_SIGNING_KEY` / owner password material | Owner vault | Privileged desks | Medium |
| P3 | `VAPID_PRIVATE_KEY` | Push | Hygiene | Low |
| Never enable | `SOLANA_PRIVATE_KEY`, `GMGN_PRIVATE_KEY`, live exchange keys | — | Live trading hard-off | **Do not introduce** |

Encrypted local backups pointer (if present): `.env-backups/README-ENCRYPTED.md` → `~/.synexus-secure/` (do not commit keys).

---

## Dual-key rotation pattern (providers)

```text
1. Create NEW key in provider console (keep OLD active).
2. Set NEW on Vercel Preview → smoke Hera/SynScan/auth.
3. Set NEW on Vercel Production → smoke www.synexus.pro.
4. Update local .env.local (never commit).
5. Revoke OLD only after Preview + Production green.
6. Do not restart the Alexis paper process mid-run.
```

## Turnstile pair

- Rotate **secret** server-side first (`TURNSTILE_SECRET_KEY` on Vercel).
- Then rotate **site** key (`VITE_TURNSTILE_SITE_KEY`) and **redeploy** the client bundle so the widget matches.
- Verify: empty token → 403; fake token → 403; real widget → allow.

## Supabase (owner interactive)

1. Dashboard → Project Settings → API: roll service role only with deploy ready.
2. Auth → Providers / MFA: confirm TOTP enabled for privileged users.
3. Run Security Advisor after rotate; confirm RLS still enabled on customer tables.

## Explicitly deferred until paper ends

- Helius plan upgrade / new key cutover that would require process restarts affecting local paper market reads (if paper shares the same key quota). Prefer waiting until **2026-12-17T09:23Z** or using a **separate** Helius key for paper vs production if credits allow.

---

## Verification after rotation (no secret echo)

```bash
# Names only
vercel env ls --environment production | rg 'HELIUS|TURNSTILE|OPENAI|SUPABASE|PYTH|NANSEN'
# Functional (expect status codes, not bodies with secrets)
curl -sS -o /dev/null -w '%{http_code}\n' https://www.synexus.pro/
# Turnstile fail-closed already covered by npm run test:security-hardening
```
