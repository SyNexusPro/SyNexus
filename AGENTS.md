# SyNexus agent instructions

## Sole authorized workspace

Develop **only** in `/Users/chrisdebates/SyNexus` with GitHub remote `SyNexusPro/SyNexus`.

Before coding, committing, building, or deploying, run:

```bash
npm run verify:workspace
```

Do **not** open, edit, or treat as the app:

- `~/SyNexus-Recovery-*`
- `Documents/SyNexus-Baseline-*` / `SyNexus-Checkpoint-*`
- `Documents/SyNexus-Complete-Backup`
- Cursor `.cursor/worktrees` or any extra `git worktree`

Those trees are **archives**. Preserve them. Never restore them over tip without explicit owner approval and a selective file review.

## Production references

- Production Git branch: `origin/main`
- Active feature work: `feat/titan-master-execution` (push via PR; do not merge/deploy without owner approval)
- Vercel project: `synexus` (`prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4`) from this repo root
- iOS production Xcode project: `ios/App/App.xcodeproj` (`com.synexus.app`) — not `ios/SyNexusllc.xcodeproj`
- Android production app: `android/` (`com.synexus.app`); companion: `hera-android/` (`com.titanai.hera`)

## Hard laws

- `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` — paper only; no live submit/sign
- No force-push to `main`, `baseline/SYNEXUS-LOCKED-V1`, or `backup/SYNEXUS-LOCKED-BASELINE-V1`
- No hard-reset of shared branches; no secret commits
- Do not create Best-of-N runs, automatic extra worktrees, or parallel agent frameworks

## Identity gate

`scripts/verify-workspace-identity.mjs` and `.cursor/hooks` enforce local Cursor identity (cwd, origin, single worktree, live hard-off). Failures are blockers — stop and fix workspace identity first.

On GitHub Actions / Vercel the same script runs in **portable** mode: it still requires live hard-off and refuses recovery/worktree path fragments, but it does **not** require the owner Mac absolute path so CI and production builds keep working. Portable mode also activates for `/home/runner/work/` and `/vercel/` checkouts even if CI env vars are cleared. Cursor hooks force **strict** mode only on the owner Mac.
