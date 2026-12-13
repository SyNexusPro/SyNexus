# Certified recovery procedure

This procedure restores the locally certified SyNexus tree. It does not deploy production and it does not delete earlier backups.

## Authoritative local version

- Branch: `production/certified`
- Tag: `synexus-certified-20261210`
- The tag identifies the certified commit after the version lock is created.

## Restore from Git

1. Keep the current working tree. Do not delete `SyNexus-hera-backups` or historical reports.
2. Create an isolated worktree from the certified tag:
   `git worktree add ../SyNexus-certified-restore synexus-certified-20261210`
3. In that worktree, run `npm ci` so dependency versions come from `package-lock.json`.
4. Run `node scripts/certification/regression-gate.mjs`.
5. Replace the active development tree only after the owner approves the restore.

## Restore from the encrypted backup

The encrypted archive and its key are stored outside the repository under `/Users/chrisdebates/SyNexus-hera-backups/certified-20261210/`.

1. Decrypt into a new directory. Do not overwrite the current tree.
2. Confirm the archive checksum recorded in `RELEASE_MANIFEST.json`.
3. Restore `.env.local` only onto the owner machine. Do not commit it.
4. Run the regression gate before using the restored tree.

## Production

Production at www.synexus.pro remains on `main` until the owner approves a deployment of the certified commit. An older build must not replace the certified tree without that approval and a passing regression gate.

## Emergency stop

Live trading stays disabled. `ALEXIS_LIVE_EXECUTION_HARD_OFF` remains true in code. Recovery must not enable `ALEXIS_LIVE_TRADING_ENABLED`, `TITAN_GATEWAY_LIVE_ENABLED`, or `VITE_TRADING_ENABLED`.
