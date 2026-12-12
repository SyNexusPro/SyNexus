SyNexus Titan Olympus Phase 5 — Recovery Checkpoint
====================================================

Purpose: restore point before Phase 5 API integration / stabilization.

Preserved:
- Git HEAD + branch + status + diff stat (no force operations)
- Env KEY NAMES + presence lengths only (never secret values)
- Snapshots of critical server modules under snapshots/

Rules for restore:
- Do not delete environment variables or credential files.
- Restore code from snapshots/ or git checkout of HEAD recorded in HEAD.txt
- Hera/Alexis memory lives in Supabase / runtime stores — not overwritten by this checkpoint

Live trading remains hard-off for the entire Phase 5 track.
