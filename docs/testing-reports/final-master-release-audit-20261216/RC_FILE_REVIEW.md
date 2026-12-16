# Release candidate — changed file review

**Git HEAD (committed):** `a5c714039202d6af442b2b132421c67a7228e139`  
**Branch:** `feat/titan-master-execution`  
**Baseline tag:** `SYNEXUS-LOCKED-BASELINE-V1` (preserved — no force-push / no history rewrite)  
**Dirty tree:** Yes — Turnstile/MFA/security/audit work **not committed** (awaits owner)  
**Force-push / tag delete:** **Not performed**

---

## Product / security delta (include in RC commit when approved)

| Path | Nature |
| --- | --- |
| `api/_routes/auth/` (new) | Turnstile verify route |
| `api/_routes/ownerUnlock.ts` | AAL2 / Turnstile fail-closed |
| `api/gateway.ts` | Rate limit / route wiring |
| `lib/server/turnstile.ts` | Server siteverify |
| `lib/server/apiRateLimit.ts` | API limits |
| `lib/server/security/*` | MFA bypass + Turnstile tests |
| `src/components/TurnstileField.tsx` | Widget |
| `src/security/assertTurnstile.ts` | Client assert |
| `src/components/{PasswordRecoveryPanel,QuickOperatorLogin,PulseOperatorLink}.tsx` | Turnstile / operator wiring |
| `src/lib/{alwaysOnSignIn,ownerAccess,supabaseData}.ts` | Auth/session |
| `src/pages/Pulse.tsx`, `src/index.css`, `src/vite-env.d.ts` | Pulse + types |
| `supabase/migrations/20261216_mfa_aal2_rls_hardening.sql` | jwt_aal + RLS AAL2 |
| `package.json` / `package-lock.json` | `@gsknnft/bigint-buffer` override |
| `public/hera-companion/update.json`, `releases/hera-companion/update.json` | Forward-only **1.16-hera** |
| `scripts/alexis-paper-24h-run.mjs` | `ALEXIS_PAPER_24H_OUT_DIR` (no strategy reset) |
| `tests/hera-voice/companionRestoreGuards.test.ts` | Floor → 1.16 |
| `tests/titan-intelligence-exam/runner/runExam.ts` | Exam dir env |
| `tests/titan-intelligence-exam/final-1000/` | Fresh 1000 bank |
| `.github/dependabot.yml` | Cooldown 7d (Semgrep HIGH fix) |
| `.github/workflows/certified-regression.yml` | Pin checkout/setup-node SHAs |
| `vite.config.ts` | Minor RC wiring |

## Audit / evidence (safe to commit as docs)

- `docs/testing-reports/final-master-release-audit-20261216/**`
- `FINAL_MASTER_RELEASE_AUDIT.md`, `EXECUTIVE_SUMMARY_FINAL_MASTER_AUDIT.md`
- Turnstile verify notes under `security-hardening-20261216/`
- Preserved interrupted paper: `…/alexis-paper-24h-PRESERVED-interrupted-20261216/`

## Exclude from RC commit

| Path | Reason |
| --- | --- |
| `.env*`, credentials | Secrets |
| `tsconfig.tsbuildinfo` | Build artifact noise |
| Live paper `cycles.jsonl` / runner PID state if still mutating | Prefer snapshot after 24h ends |
| Any `vendor/alexus-engine/.env` | Keep neutralized; never commit live keys |

## Reproducibility recipe (after owner approves commit)

```bash
git status
# stage product + docs lists above only
git commit  # owner-approved message
git tag -a RC/titan-final-YYYYMMDD -m "Titan final RC (no Apple submit)"
# push only with owner approval — no --force
```

**Protected refs:** do not force-push `main`, `baseline/SYNEXUS-LOCKED-V1`, or delete `SYNEXUS-LOCKED-BASELINE-V1`.

## Count note

Working tree shows ~120 paths including large historical audit dumps under `titan-master-championship-audit-20261213/` and exam raw logs. Treat those as **evidence archives**, not product delta. Core product/security delta is the table above (~35 paths).
