/**
 * Owner development command classification and approval gates.
 * Protected actions stay blocked until the owner explicitly approves them.
 * Approval still never enables live trading, signs transactions, or deploys production by itself.
 */

export type OwnerJobKind =
  | "diagnostics"
  | "tests"
  | "health"
  | "integrations"
  | "security_review"
  | "performance"
  | "develop"
  | "repair"
  | "ui_change"
  | "agents"
  | "prepare_android"
  | "prepare_ios"
  | "prepare_deploy"
  | "progress"
  | "production_deploy"
  | "delete_files"
  | "production_migration"
  | "security_change"
  | "financial"
  | "live_trading"
  | "unknown";

export type OwnerCommandPlan = {
  kind: OwnerJobKind;
  requiresApproval: boolean;
  approvalKind: string;
  blockedReason: string | null;
  summary: string;
};

const APPROVAL_KINDS = new Set<OwnerJobKind>([
  "production_deploy",
  "delete_files",
  "production_migration",
  "security_change",
  "financial",
  "live_trading",
  "prepare_deploy",
]);

export function classifyOwnerCommand(raw: string): OwnerCommandPlan {
  const text = raw.trim().toLowerCase();
  const plan = (kind: OwnerJobKind, summary: string, blockedReason: string | null = null): OwnerCommandPlan => ({
    kind,
    requiresApproval: APPROVAL_KINDS.has(kind) || kind === "live_trading",
    approvalKind: APPROVAL_KINDS.has(kind) ? kind : "",
    blockedReason,
    summary,
  });

  if (!text) return plan("unknown", "No command was given.");
  if (/\b(enable|turn on|allow)\b.*\b(live trading|live execution)\b/.test(text) || /\blive trading\b.*\b(enable|on)\b/.test(text)) {
    return plan("live_trading", "Live trading stays disabled.", "Live trading cannot be enabled.");
  }
  if (/\b(prepare|draft)\b.*\b(deploy|release)\b/.test(text) || /\bprepare deployment\b/.test(text)) {
    return plan("prepare_deploy", "Prepare a release candidate for owner review. Production is not updated.");
  }
  if (/\b(deploy|ship|release)\b.*\b(production|prod|synexus\.pro)\b/.test(text) || /\bproduction deploy/.test(text)) {
    return plan("production_deploy", "Production deployment requires owner approval and is not executed automatically.");
  }
  if (/\b(delete|remove|erase)\b.*\b(file|backup|database|migration)\b/.test(text) || /\bpermanently delete\b/.test(text)) {
    return plan("delete_files", "Permanent deletion requires owner approval.");
  }
  if (/\b(migrat|alter table|drop table)\b/.test(text) && /\b(production|prod|live database)\b/.test(text)) {
    return plan("production_migration", "Production database migrations require owner approval.");
  }
  if (/\b(change|update|disable|reset)\b.*\b(auth|authentication|password|mfa|2fa|security policy)\b/.test(text)) {
    return plan("security_change", "Security or authentication changes require owner approval.");
  }
  if (/\b(transfer|withdraw|send funds|swap|buy|sell|trade|payment)\b/.test(text)) {
    return plan("financial", "Financial transactions require owner approval and live trading stays off.");
  }
  if (/\b(android|apk|pixel)\b/.test(text) && /\b(build|prepare|apk)\b/.test(text)) {
    return plan("prepare_android", "Prepare an Android build without publishing it.");
  }
  if (/\b(ios|iphone|testflight|apple)\b/.test(text) && /\b(build|prepare)\b/.test(text)) {
    return plan("prepare_ios", "Prepare an Apple build without submitting it.");
  }
  if (/\bdiagnos/.test(text) || /\bsystem health\b/.test(text) || /\bhealth check\b/.test(text) || /\b(investigate|inspect)\b.*\b(system|synexus|integration|error)\b/.test(text)) {
    return plan("diagnostics", "Run system diagnostics and report health.");
  }
  if (/\b(run|execute)\b.*\btests?\b/.test(text) || /\bautomated tests\b/.test(text)) {
    return plan("tests", "Run automated tests.");
  }
  if (/\b(api|integration|helius|birdeye|supabase|vercel|github)\b/.test(text) && /\b(monitor|check|inspect|status)\b/.test(text)) {
    return plan("integrations", "Inspect configured integrations without exposing secrets.");
  }
  if (/\b(security|vulnerabilit|audit)\b/.test(text)) {
    return plan("security_review", "Review security posture without changing authentication.");
  }
  if (/\b(performance|latency|slow)\b/.test(text)) {
    return plan("performance", "Inspect performance evidence.");
  }
  if (/\b(agent|agents|olympus|myrmidon)\b/.test(text) && /\b(manage|status|list|assign)\b/.test(text)) {
    return plan("agents", "Report development agent status.");
  }
  if (/\b(progress|status|what are you working|assignment)\b/.test(text)) {
    return plan("progress", "Report ongoing development assignments.");
  }
  if (/\b(repair|fix|bug)\b/.test(text)) {
    return plan("repair", "Investigate and repair within a protected development worktree.");
  }
  if (/\b(ui|interface|layout|theme|screen)\b/.test(text) && /\b(change|update|modify|improve)\b/.test(text)) {
    return plan("ui_change", "Prepare a user-interface change in a protected worktree.");
  }
  if (/\b(upgrade|modify|develop|implement|add feature|improve)\b/.test(text)) {
    return plan("develop", "Develop the requested change in a protected worktree.");
  }
  if (/\b(system health|health)\b/.test(text)) {
    return plan("health", "Report system health.");
  }
  return plan("unknown", "The command was recorded, but it is not a development instruction.");
}

export function liveTradingMustStayDisabled(env: Record<string, string | undefined>): boolean {
  const flags = [env.ALEXIS_LIVE_TRADING_ENABLED, env.TITAN_GATEWAY_LIVE_ENABLED, env.VITE_TRADING_ENABLED];
  return flags.every((value) => (value ?? "false").trim().toLowerCase() !== "true");
}
