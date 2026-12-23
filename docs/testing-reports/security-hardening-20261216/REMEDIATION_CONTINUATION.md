# Security Remediation Continuation (from 192ed96)

**Date:** 2026-12-16  
**Baseline preserved:** `192ed96` / tag `security/hardening-20261216`  
**Live trading:** hard-off unchanged  
**Apple submit:** still blocked

---

## 1. High-severity dependency investigation (16 → 4)

### Unique root advisories

| Advisory | Package | CWE | Exploitability | Production reachability |
| --- | --- | --- | --- | --- |
| [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) | `zod` `<4.6.6` | CWE-770 | DoS via oversized unbounded arrays; **CVE rejected** by CNA (expected validator work without body limits). Still flagged by npm/GH. | Was reachable only inside client wallet/AppKit/`@x402` trees — **not** SyNexus server request validation. |
| [GHSA-3gc7-fjrx-p6mg](https://github.com/advisories/GHSA-3gc7-fjrx-p6mg) | `bigint-buffer` `≤1.1.5` | CWE-120 | Native buffer overflow in `toBigIntLE()`. | Transitive via `@solana/buffer-layout-utils` → `@solana/spl-token` → AppKit Solana adapter. **Client wallet path only.** No SyNexus direct import. No fix upstream; `npm audit fix --force` would downgrade spl-token to 0.1.8 (breaking). |

### Cascading “high” package rows (npm audit counting)

Before remediation, npm listed **16 highs** — almost all **via** edges into the two roots above (`@reown/appkit*`, `@x402/*`, `@solana/spl-token`, etc.), not 16 distinct flaws.

### Remediation applied (no `--force`)

| Action | Result |
| --- | --- |
| Removed unused runtime dependency `@walletconnect/solana-adapter` (nested AppKit 1.8 + zod 3) | Legacy adapter retired; AppKit remains the SyN Wallet path |
| `overrides`: `@x402/*@2.34.0` (declares `zod ^4.6.6`) + `zod@4.6.7` | All zod instances resolve to **4.6.7** |
| Stubbed `createWalletConnectProvider` to refuse legacy connect | Preserves discovery name/icon; directs users to AppKit |

### After remediation (`npm audit --omit=dev`)

| Severity | Count |
| --- | --- |
| Critical | **0** |
| High | **4** (all `bigint-buffer` cascade) |
| Moderate | 12 |

**Residual highs (accepted with mitigation, owner review required):**

1. `bigint-buffer` — GHSA-3gc7-fjrx-p6mg  
2. `@solana/buffer-layout-utils` — via bigint-buffer  
3. `@solana/spl-token` — via buffer-layout-utils  
4. `@reown/appkit-adapter-solana` — via spl-token  

**Mitigation:** Non-custodial; no server-side bigint-buffer; wallet keys never leave user wallet; force-upgrade blocked as it breaks Solana. Revisit when Solana/`bigint-buffer` ships a patch.

---

## 2. Credential rotation (names only — no secret values)

Historical / local exposure classes requiring **owner rotation**:

| Class | Env key names (examples) | Source |
| --- | --- | --- |
| Stripe test secret | historical `sk_test_…` in old git `.env` commit | Gitleaks git history (prior pass) |
| Supabase | `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, `SUPABASE_JWT_SECRET`, anon/publishable | `.env-backups` (now encrypted) |
| OpenAI / voice | `OPENAI_API_KEY`, `ELEVENLABS_API_KEY` | backups |
| Alchemy / Helius / Birdeye / Nansen | `ALCHEMY_*`, `HELIUS_API_KEY`, `BIRDEYE_API_KEY`, `NANSEN_API_KEY` | backups |
| Owner signing | `SYNEXUS_OWNER_SIGNING_KEY`, `SYNEXUS_OWNER_PASSWORD` | backups |
| Wallet/trading secrets | `SOLANA_PRIVATE_KEY`, `GMGN_PRIVATE_KEY` | backups — **rotate & keep live trading off** |
| Push | `VAPID_PRIVATE_KEY` | backups |
| Cron / ingest | `CRON_SECRET`, `HERA_INGEST_TOKEN`, `TITAN_EVENT_SECRET` | backups |

### Encryption of local `.env-backups`

- Plaintext tree removed from the working copy.
- AES-256-CBC archive: `~/.synexus-secure/env-backups-20261216.tar.gz.enc`
- Key (mode 600): `~/.synexus-env-backups.key`
- Pointer: `.env-backups/README-ENCRYPTED.md`

Decrypt instructions are in that README. **Do not commit the key or decrypted files.**

---

## 3. Supabase MFA / RLS migration

| File | Purpose |
| --- | --- |
| `supabase/migrations/20261216_mfa_aal2_rls_hardening.sql` | `jwt_aal()`, AAL2 write gates, own-row RLS |
| `supabase/migrations/20261216_mfa_aal2_rls_hardening_rollback.sql` | Rollback without dropping `jwt_aal()` |
| `supabase/mfa_security.sql` | Same hardening (manual apply artifact) |

### Backup → apply → validate → rollback

1. **Backup:** Supabase Dashboard → Database → Backups (PITR) or `pg_dump` of `public` schema.  
2. **Apply (staging first):** `npm run supabase:migrate` or SQL editor run of `20261216_mfa_aal2_rls_hardening.sql`.  
3. **Validate:** Security Advisor; sign in as user A and confirm user B’s `watchlists`/`profiles`/`security_events` are empty; attempt profile update at `aal1` → denied.  
4. **Rollback:** run `20261216_mfa_aal2_rls_hardening_rollback.sql` then restore from backup if needed.

Static policy tests: `lib/server/security/rlsIsolation.policy.test.ts` (pass).

---

## 4. Staging ZAP-style + MobSF-style testing

### Staging target (isolated preview only)

`https://synexus-a76s5y128-synexuspro-projects.vercel.app`  
(Vercel Authentication protected; probes via `vercel curl --deployment …`)

| Probe | Result |
| --- | --- |
| POST `/api/owner-unlock` `{}` | Denied — “Sign in with the owner account.” |
| POST unlock + fake JWT | Denied — no grant |
| POST `/api/owner/olympus` | Denied — sign in required |
| POST `/api/owner/hera` | Denied — sign in required |
| POST `/api/titan/chat` injection | `blocked_content` |
| GET `/api/markets/pulse` | Public market rows only (expected) |
| HSTS on preview | Present |

**Full OWASP ZAP desktop/docker:** not available on this Intel Mac host (no Docker). Baseline probe script: `scripts/security/staging-zap-baseline.mjs`. Report: `zap-baseline-staging.json`.

### MobSF

- Full MobSF requires Docker (unavailable here).  
- Static APK pass on `public/hera-companion/hera-companion.apk`: **0** secret-like string hits.  
- Owner: run MobSF Docker against that APK + iOS IPA when builds are ready.

---

## 5. MFA / API bypass tests

`lib/server/security/ownerMfaBypass.test.ts` — **pass**:

- aal1 unlock rejected  
- missing auth rejected  
- non-owner rejected  
- web owner grant does **not** bypass privileged TOTP  
- Turnstile enforced when secret configured  

Plus prior suite `npm run test:security-hardening` — **32 pass**.  
Alexis lockdown + security veto + Hera owner routes — **pass**. Live hard-off intact.

---

## 6. Exact owner actions remaining

1. **Accept or clear residual `bigint-buffer` highs** (no compatible upstream fix).  
2. **Rotate** credentials listed in §2 (especially service role, owner signing, OpenAI, Alchemy/Helius, any wallet private keys from backups).  
3. **Apply** `20261216_mfa_aal2_rls_hardening.sql` on staging → Security Advisor → production.  
4. **Cloudflare Turnstile**  
   - Create free Turnstile site (widget for `www.synexus.pro` + preview domains).  
   - Set `TURNSTILE_SECRET_KEY` on Vercel (server).  
   - Set `VITE_TURNSTILE_SITE_KEY` on Vercel (client).  
   - Optional: enable Supabase Auth captcha with the same site key.  
5. **Authenticator enrollment**  
   - Sign in as owner → `/security/setup` → enroll TOTP → verify to `aal2`.  
   - Confirm `/api/owner-unlock` fails until aal2.  
   - Enroll admins (`@synexus.pro` / role admin) the same way.  
6. **Deploy** this remediation commit to a new preview; re-run `vercel curl` probes.  
7. **MobSF Docker** on companion APK + iOS IPA when ready.  
8. **Do not** submit to Apple until this report is approved.
