# SYNEXUS-LOCKED-BASELINE-V1 — Lock Report

Generated: 2026-12-12

## Git refs (GitHub)

| Ref | Value |
|-----|--------|
| Annotated tag | `SYNEXUS-LOCKED-BASELINE-V1` → commit `430170be753bb3ce073387e99240625d40891b46` |
| Tag object | `270dc241df9f47ae7dfda0c03925731dd9e39af2` |
| Branch `baseline/SYNEXUS-LOCKED-V1` | `430170be753bb3ce073387e99240625d40891b46` (protected) |
| Branch `backup/SYNEXUS-LOCKED-BASELINE-V1` | `430170be753bb3ce073387e99240625d40891b46` (protected) |
| `origin/main` (production track) | `91d226cba675a9cc9a94fb97d0286e2d89aa7e50` — **not yet merged** |

## Push confirmation

- Pushed: `baseline/SYNEXUS-LOCKED-V1`, `backup/SYNEXUS-LOCKED-BASELINE-V1`, tag `SYNEXUS-LOCKED-BASELINE-V1`
- PR for production sync: https://github.com/SyNexusPro/SyNexus/pull/1 (`baseline/SYNEXUS-LOCKED-V1` → `main`)

## Branch protection

- `baseline/SYNEXUS-LOCKED-V1`: force-push **disabled**, deletions **disabled**, enforce_admins **true**, 1 approving review
- `backup/SYNEXUS-LOCKED-BASELINE-V1`: same
- `main`: already protected (force-push off, deletions off, required `regression` check)

## Cursor / regression rules

- `.cursor/rules/synexus-locked-baseline-v1.mdc` (alwaysApply)
- `.cursor/rules/forward-only-development.mdc` updated to point at locked baseline
- Tests: `tests/baseline/lockedBaselineV1.test.ts`, Hera companion restore guards — **PASS**
- `scripts/verify-hera-companion-protected.mjs` — **PASS**

## Secrets

- Not committed: `.env*`, APK binaries (`releases/**/*.apk`), `ENV_LOCAL_BACKUP_KEYS_REDACTED.txt`

## Platform sync

| Surface | Status |
|---------|--------|
| GitHub baseline tag/branches | Synced at `430170b` |
| Vercel / production (`main`) | Still on `91d226c` until PR #1 merge + deploy approval |
| Local | On `baseline/SYNEXUS-LOCKED-V1` @ tag tip |
| Android companion | `1.14-hera` / versionCode 16 in tree |
| iOS project | Present (`ios/App`) |

## Remaining owner actions

1. Merge PR https://github.com/SyNexusPro/SyNexus/pull/1 when ready so `main`/Vercel track the locked baseline.
2. Re-auth GitHub CLI with `workflow` scope to publish `.github/workflows/certified-regression.yml` (push rejected without it).
3. Explicit approval required before production Vercel deploy of the merged baseline.
4. Historical branches listed in `docs/baseline/ARCHIVED-BRANCHES.md` were **not deleted** (preserved).
