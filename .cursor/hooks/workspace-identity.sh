#!/bin/bash
# Gate: require canonical SyNexus workspace for session start and risky shells.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
input=$(cat || true)
event=$(printf '%s' "$input" | python3 -c 'import json,sys
try:
  d=json.load(sys.stdin)
except Exception:
  d={}
print((d.get("hook_event_name") or d.get("event") or "").strip())' 2>/dev/null || true)

cd "$ROOT"
# Cursor local tasks always use strict identity (never portable CI mode).
export SYNEXUS_WORKSPACE_IDENTITY=strict
unset CI GITHUB_ACTIONS VERCEL VERCEL_ENV || true
if ! node scripts/verify-workspace-identity.mjs >/tmp/synexus-workspace-identity.out 2>/tmp/synexus-workspace-identity.err; then
  msg=$(tr '\n' ' ' </tmp/synexus-workspace-identity.err | head -c 500)
  if [ "$event" = "sessionStart" ]; then
    # sessionStart: fail closed via exit 2 when identity is wrong
    echo "Workspace identity failed: ${msg}" >&2
    exit 2
  fi
  printf '%s\n' "{\"permission\":\"deny\",\"user_message\":\"SyNexus workspace identity failed. Develop only in /Users/chrisdebates/SyNexus.\",\"agent_message\":\"Workspace identity gate failed: ${msg}\"}"
  exit 0
fi

if [ "$event" = "sessionStart" ]; then
  printf '%s\n' '{"additional_context":"Canonical SyNexus workspace verified (/Users/chrisdebates/SyNexus). Live trading hard-off remains engaged. Do not open Recovery/checkpoint clones, create extra worktrees, or run Best-of-N isolated agents."}'
  exit 0
fi

printf '%s\n' '{"permission":"allow"}'
exit 0
