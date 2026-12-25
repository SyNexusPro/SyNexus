#!/bin/bash
# Block automatic Best-of-N / extra worktree / isolated runner patterns unless owner explicitly overrides.
set -euo pipefail
input=$(cat || true)
# Prefer python for JSON; fall back to allow if parse fails open only for non-matching events.
payload="$input"
cmd=$(printf '%s' "$payload" | python3 -c 'import json,sys
try:
  d=json.load(sys.stdin)
except Exception:
  d={}
print(d.get("command") or d.get("tool_input",{}).get("command") or "")
print(d.get("subagent_type") or d.get("subagentType") or d.get("type") or "")
print(d.get("prompt") or d.get("description") or "")
' 2>/dev/null || printf '\n\n')

command=$(printf '%s' "$cmd" | sed -n '1p')
subagent=$(printf '%s' "$cmd" | sed -n '2p')
desc=$(printf '%s' "$cmd" | sed -n '3p')
blob=$(printf '%s %s %s' "$command" "$subagent" "$desc" | tr '[:upper:]' '[:lower:]')

deny_msg() {
  printf '%s\n' "{\"permission\":\"deny\",\"user_message\":\"$1\",\"agent_message\":\"$1\"}"
  exit 0
}

if printf '%s' "$blob" | grep -Eq 'best-of-n|best_of_n|bestofn|isolated git worktree|git worktree add|\.cursor/worktrees'; then
  deny_msg "Blocked: extra worktrees / Best-of-N / isolated runners are disabled for SyNexus. Use /Users/chrisdebates/SyNexus only."
fi

if printf '%s' "$subagent" | grep -Eqi 'best-of-n-runner|bestofn'; then
  deny_msg "Blocked: best-of-n-runner subagent is disabled for SyNexus consolidation."
fi

printf '%s\n' '{"permission":"allow"}'
exit 0
