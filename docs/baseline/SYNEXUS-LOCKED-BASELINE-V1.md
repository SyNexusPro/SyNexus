# SYNEXUS-LOCKED-BASELINE-V1

Official locked development baseline for SyNexus, Titan AI, Hera, and Alexis.

| Ref | Purpose |
|-----|---------|
| Tag `SYNEXUS-LOCKED-BASELINE-V1` | Permanent annotated release marker |
| Branch `baseline/SYNEXUS-LOCKED-V1` | Protected baseline tip |
| Branch `backup/SYNEXUS-LOCKED-BASELINE-V1` | Identical backup tip |

## Policy

- Forward development only from this baseline
- No unauthorized regressions, rollbacks, or force-pushes to protected refs
- Owner approval required to revert approved features or rewrite history
- Cursor rule: `.cursor/rules/synexus-locked-baseline-v1.mdc`

## Companion restore

- Checkpoint: `checkpoint/hera-android-restore-1.14-20261211`
- APK floor: Hera companion `1.14-hera` / versionCode 16
- Guards: `tests/hera-voice/companionRestoreGuards.test.ts`
