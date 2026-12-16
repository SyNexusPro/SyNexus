# SyNexus Security Hardening Report

**Date:** 2026-12-16  
**Scope:** SyNexus / Hera / Alexis / SynScan / connected API surfaces  
**Status:** HARDENING IMPLEMENTED — **NOT cleared for Apple TestFlight** until owner reviews this report and residual highs  
**Live trading:** `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` (verified by tests)  
**Apple submit:** **Blocked** pending owner approval of this report

---

## Executive verdict

Controls required by the pre-TestFlight security directive were implemented and unit-verified for MFA policy, owner AAL2 unlock, Turnstile server verification, API rate limits, HTTP security headers, Dependabot, Gitleaks, Semgrep CE, and Alexis/Hera owner + live-trading guards.

**Release gate “zero unresolved critical/high” is NOT met** for production npm dependencies: **0 critical / 16 high** remain in the wallet / Solana transitive tree (`zod` DoS via AppKit, `bigint-buffer` overflow — no safe non-breaking fix). Owner must accept residual risk or authorize a wallet-stack upgrade pass before TestFlight.

ZAP, MobSF, and Supabase Security Advisor require owner-authorized staging / dashboard access and were **not** executed in this pass.

---

## What shipped (this pass)

| Control | Evidence |
| --- | --- |
| Privileged TOTP (owner/admin) | `src/security/mfaPolicy.ts`, `src/security/mfa.ts` — phone-only no longer satisfies privileged desks; companion keeps device-bound grant bypass |
| MFA guards | `AuthGuard` / `MfaGuard` no longer skip MFA for web owner grant |
| Owner unlock AAL2 | `api/_routes/ownerUnlock.ts` — first-time grant requires `aal2`; grant refresh allowed for companion/cold start |
| JWT AAL decode | `lib/server/ownerSession.ts` `aalFromAccessToken` |
| Turnstile (server) | `lib/server/turnstile.ts` — siteverify; wired on password unlock; skips when secret unset |
| Turnstile (client helper) | `src/security/turnstileClient.ts` — mounts when `VITE_TURNSTILE_SITE_KEY` set |
| Captcha passthrough | `signInWithEmail` / `signUpWithEmail` accept optional `captchaToken` for Supabase captcha |
| API rate limits | `lib/server/apiRateLimit.ts` + `api/gateway.ts` |
| Security headers | `lib/server/httpSecurityHeaders.ts` + `vercel.json` `headers` (HSTS, nosniff, frame deny, CSP, COOP, Permissions-Policy) |
| RLS / AAL SQL | `supabase/mfa_security.sql` — `jwt_aal()`, AAL2 writes, `security_events` RLS |
| Dependabot | `.github/dependabot.yml` (npm + GitHub Actions, weekly) |
| Gitleaks allowlist | `.gitleaks.toml` |
| Biometrics | Existing Capacitor Secure Storage + biometric vault preserved (`src/lib/biometricLogin.ts`) |
| Session revocation | Existing Security Settings `signOut({ scope: "others" })` + step-up |
| Live trading hard-off | Tests pass — live denied even with env flags |

### Unit tests run (25 + 7 security/owner)

```text
tsx --test lib/server/turnstile.test.ts
               lib/server/apiRateLimit.test.ts
               lib/server/httpSecurityHeaders.test.ts
               lib/server/ownerSession.aal.test.ts
               lib/server/owner/ownerAccess.test.ts
               lib/server/alexis/liveLockdown.test.ts
               src/security/mfa.privileged.test.ts
→ 25 pass

tsx --test lib/server/alexis/securityVeto.test.ts
               lib/server/hera/ownerAccess.test.ts
→ 7 pass (honeypot veto, owner-only executive routes, hard-off)
```

---

## Scanner results

### npm audit (`npm audit --omit=dev`)

| Severity | Count | Notes |
| --- | --- | --- |
| Critical | **0** | Pass |
| High | **16** | Residual — AppKit / WalletConnect / `@x402/*` → `zod` GHSA-mrhx; Solana → `bigint-buffer` GHSA-3gc7. Suggested `npm audit fix --force` downgrades `@walletconnect/solana-adapter` to **0.0.8** (breaking). **Not applied.** |
| Moderate | 11–12 | Mostly transitive |

**Remediation stance:** Preserve wallet connectivity. Owner-authorized major upgrade pass required to clear highs.

### Gitleaks 8.21.2

| Scan | Findings | Triage |
| --- | --- | --- |
| Working tree (`--no-git`) | 688 | Dominated by gitignored `.env-backups/`, bundled public assets, storage-key false positives |
| Git history | 25 | Mostly false positives; **historical** `sk_test_…` Stripe token once committed in `.env` (commit `ff36fb44`); DexScreener report mint address misclassified as API key |

**Owner actions required**

1. Rotate any credentials that ever lived in committed `.env` / local `.env-backups` (Stripe test key, Alchemy/OpenAI/etc. from local backups). Backups are gitignored but exist on disk.
2. Confirm Stripe test key in history is revoked/rotated even if unused in production.
3. Do not commit `.env*` or `.env-backups/`.

### Semgrep CE 1.136.0

- Configs: `p/owasp-top-ten`, `p/typescript`
- Targets: `api/`, `lib/server/`, `src/security/`, `src/lib/hera/`
- **Findings: 0 blocking**

### Dependabot

- Enabled via `.github/dependabot.yml` (free). PRs appear after merge to the default branch on GitHub.

### Cloudflare Turnstile

- Server verification implemented.
- **Keys not present in this environment** — set `TURNSTILE_SECRET_KEY` (server) and `VITE_TURNSTILE_SITE_KEY` (client) in Vercel / local env. Until set, verification is skipped (documented gap).

### Supabase Security Advisor

- **Not run** — requires Supabase dashboard / Management API with owner credentials.
- SQL hardening artifact ready: `supabase/mfa_security.sql` (apply via owner-approved migrate).

### OWASP ZAP / MobSF

- **Not run** — need authorized staging URL and iOS/Android release artifacts. Schedule after owner staging approval.

---

## Hera / Alexis protection (verified)

| Control | Result |
| --- | --- |
| Live execution hard-off | PASS (`liveLockdown.test.ts`, `securityVeto.test.ts`) |
| Challenger / honeypot veto | PASS — Alexis cannot override |
| Owner-only executive routes | PASS (`hera/ownerAccess.test.ts`) |
| Approved tools only | Intact (`lib/server/hera/approvedTools.ts`) |
| Prompt / seed refusal path | Referenced in sentinel monitor; not weakened |
| Wallet private keys / seeds | Not exposed by unlock or MFA paths |
| Companion latency | Interactive TOTP bypassed only for `hera-companion` + device grant |

---

## Severity register

| ID | Severity | Item | Status |
| --- | --- | --- | --- |
| H-01 | High | npm `zod` DoS via AppKit/x402 | **Open** — residual, no safe fix without wallet major |
| H-02 | High | npm `bigint-buffer` via Solana | **Open** — no upstream fix |
| M-01 | Medium | Turnstile keys unset | **Open** — code ready; configure env |
| M-02 | Medium | Historical Stripe `sk_test` in git | **Owner rotate** |
| M-03 | Medium | Local `.env-backups` secrets on disk | **Owner rotate + delete backups** |
| M-04 | Medium | Supabase Advisor / migrate AAL SQL | **Owner run** |
| L-01 | Low | ZAP staging scan | Pending |
| L-02 | Low | MobSF mobile builds | Pending |
| — | Info | Semgrep CE | Cleared (0 findings) |
| — | Info | Critical npm | Cleared (0) |

---

## Owner checklist before TestFlight

1. Review and accept or clear **H-01 / H-02** residual highs.
2. Set Turnstile site + secret keys; enable Supabase captcha if desired.
3. Apply `supabase/mfa_security.sql` (or equivalent migrate) and run Security Advisor.
4. Enroll authenticator TOTP on owner/admin accounts; confirm unlock fails at `aal1`.
5. Rotate credentials from historical `.env` / `.env-backups`.
6. Authorize ZAP against staging + MobSF on release builds.
7. Explicitly approve this report, then authorize Apple archive/TestFlight separately.

**Do not submit to Apple until the owner has reviewed and approved this report.**

---

## Artifacts

- `docs/testing-reports/security-hardening-20261216/semgrep-report.json` (0 findings)
- This report  
- Raw Gitleaks JSON retained only locally (gitignored) — may contain secret material from `.env-backups`
