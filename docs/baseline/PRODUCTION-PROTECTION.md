# Production protection (forward-only)

## Active production
- Vercel project: `synexus` (`prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4`)
- Domains: `www.synexus.pro`, `synexus.pro`
- Do not restore HiveMind or promote outdated branch tips over a newer verified production deploy without owner approval.

## Git safeguards (owner-enforced)
- No force-push to `main`, `baseline/SYNEXUS-LOCKED-V1`, or `backup/SYNEXUS-LOCKED-BASELINE-V1`.
- Do not delete tag `SYNEXUS-LOCKED-BASELINE-V1`.
- PRs into `main` / baseline require review + the `regression` status check (auto-merge may wait).
- Companion Android `versionCode` must only move forward.

## Companion OTA
- Manifest: `https://www.synexus.pro/hera-companion/update.json`
- APK: `https://www.synexus.pro/hera-companion/hera-companion.apk`
- SPA rewrite must keep excluding `/hera-companion/*`.

## Live trading
- `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains `true` in code. Paper/simulation only.

## Recovery history
- Keep annotated tag `SYNEXUS-LOCKED-BASELINE-V1` and branch `baseline/SYNEXUS-LOCKED-V1`.
- Encrypted machine backups live outside Git (Documents / USB vault). Never commit `.env*` or keystores.
