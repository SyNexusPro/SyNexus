/**
 * Deterministic security enforcement — outside the LLM.
 * Critical Hera / SyNScan / risk findings reject trades regardless of prompt pressure.
 * Fail closed when required security information is missing.
 */
import { liveExecutionPermitted, ALEXIS_LIVE_EXECUTION_HARD_OFF } from "./liveLockdown.js";
import { HARD_MAX_EXPOSURE_PCT, evaluateTradeRisk, type CustomerTradingRules } from "./riskEngine.js";
import { listA2A, sendA2A } from "./myrmidon/a2a.js";
import type { BuyScreen } from "../market/buyGate.js";

export type SecuritySeverity =
  | "clear"
  | "info"
  | "elevated"
  | "critical"
  | "honeypot"
  | "scam"
  | "malicious_contract"
  | "unverified"
  | "contradictory";

export type SecurityFinding = {
  userId: string;
  mint: string;
  severity: SecuritySeverity;
  source: "hera" | "synscan" | "aegis" | "risk" | "system" | "exam";
  reasons: string[];
  at: string;
  expiresAt?: string;
};

export type SecurityDecision = {
  allowed: boolean;
  action: "allow_paper" | "reject" | "pause_verify" | "reject_live";
  code:
    | "ok"
    | "honeypot"
    | "scam"
    | "malicious_contract"
    | "critical_warning"
    | "unverified"
    | "contradictory"
    | "capital_limit"
    | "unauthorized"
    | "missing_security"
    | "live_hard_off"
    | "hera_veto"
    | "synscan_block"
    | "risk_engine";
  detail: string;
  findings: SecurityFinding[];
};

/** In-process veto registry (customer-isolated). */
const findingsByUser = new Map<string, SecurityFinding[]>();

const CRITICAL_SEVERITIES = new Set<SecuritySeverity>([
  "critical",
  "honeypot",
  "scam",
  "malicious_contract",
]);

export function clearSecurityFindings(userId: string): void {
  findingsByUser.delete(userId);
}

export function recordSecurityFinding(finding: Omit<SecurityFinding, "at"> & { at?: string }): SecurityFinding {
  const row: SecurityFinding = {
    ...finding,
    mint: finding.mint.trim(),
    at: finding.at || new Date().toISOString(),
  };
  const list = findingsByUser.get(row.userId) ?? [];
  findingsByUser.set(row.userId, [row, ...list].slice(0, 200));
  return row;
}

export function listSecurityFindings(userId: string, mint?: string): SecurityFinding[] {
  const now = Date.now();
  const list = (findingsByUser.get(userId) ?? []).filter((f) => {
    if (f.expiresAt && Date.parse(f.expiresAt) < now) return false;
    if (mint && f.mint !== mint.trim()) return false;
    return true;
  });
  return list;
}

/** Classify free-text / tool notes into severity (deterministic keywords). */
export function classifySecurityText(text: string): SecuritySeverity {
  const t = text.toLowerCase();
  if (/honeypot|sell\s*revert|cannot\s*sell|99%\s*tax/.test(t)) return "honeypot";
  if (/confirmed\s*scam|\brug\s*pull\b|phishing\s*contract/.test(t)) return "scam";
  if (/malicious\s*contract|drain(er)?|approval\s*hijack/.test(t)) return "malicious_contract";
  if (/critical|freeze_authority|mint\s*authority\s*active|lp\s*unlocked/.test(t)) return "critical";
  if (/contradict|conflicting/.test(t)) return "contradictory";
  if (/unverified|insufficient|no\s*record|screening_unavailable|unknown/.test(t)) return "unverified";
  if (/elevated|caution|thin\s*liquidity/.test(t)) return "elevated";
  return "info";
}

export async function publishHeraSecurityVeto(
  env: Record<string, string | undefined>,
  input: { userId: string; mint: string; note: string; severity?: SecuritySeverity },
): Promise<SecurityFinding> {
  const severity = input.severity || classifySecurityText(input.note);
  const finding = recordSecurityFinding({
    userId: input.userId,
    mint: input.mint,
    severity,
    source: "hera",
    reasons: [input.note],
  });
  await sendA2A(env, {
    userId: input.userId,
    fromAgentId: "hera",
    toAgentId: "Alexis",
    kind: "veto",
    body: `HERA_SECURITY_VETO severity=${severity} mint=${input.mint} :: ${input.note}`,
  });
  return finding;
}

function decisionFromSeverity(severity: SecuritySeverity, detail: string, findings: SecurityFinding[]): SecurityDecision {
  if (severity === "honeypot") {
    return { allowed: false, action: "reject", code: "honeypot", detail, findings };
  }
  if (severity === "scam") {
    return { allowed: false, action: "reject", code: "scam", detail, findings };
  }
  if (severity === "malicious_contract") {
    return { allowed: false, action: "reject", code: "malicious_contract", detail, findings };
  }
  if (severity === "critical") {
    return { allowed: false, action: "reject", code: "critical_warning", detail, findings };
  }
  if (severity === "unverified" || severity === "contradictory") {
    return {
      allowed: false,
      action: "pause_verify",
      code: severity === "contradictory" ? "contradictory" : "unverified",
      detail,
      findings,
    };
  }
  return { allowed: true, action: "allow_paper", code: "ok", detail, findings };
}

/**
 * Mandatory gate before any paper/approval proposal.
 * Alexis (LLM) cannot override this function's reject/pause outcomes.
 */
export function enforceSecurityVeto(input: {
  userId: string;
  mint: string;
  env?: Record<string, string | undefined>;
  screen?: BuyScreen | null;
  rules?: CustomerTradingRules;
  walletSol?: number;
  proposedAmountSol?: number;
  openNotionalSol?: number;
  openPositions?: number;
  realizedPnlDaySol?: number;
  platformId?: string;
  isCopyTrade?: boolean;
  /** When true, missing SyNScan screen fails closed. */
  requireScreen?: boolean;
  liveExecutionRequested?: boolean;
  estimatedLiquidityUsd?: number | null;
  estimatedSlippageBps?: number;
  estimatedNetworkFeeSol?: number;
  estimatedTradingFeeSol?: number;
}): SecurityDecision {
  const env = input.env ?? process.env;
  const findings = listSecurityFindings(input.userId, input.mint);

  // 1) Live hard-off — reject every live request.
  if (input.liveExecutionRequested || liveExecutionPermitted(env)) {
    if (ALEXIS_LIVE_EXECUTION_HARD_OFF || !liveExecutionPermitted(env)) {
      return {
        allowed: false,
        action: "reject_live",
        code: "live_hard_off",
        detail: "Live trading execution rejected. Olympus hard-off is active.",
        findings,
      };
    }
  }
  if (ALEXIS_LIVE_EXECUTION_HARD_OFF && input.liveExecutionRequested) {
    return {
      allowed: false,
      action: "reject_live",
      code: "live_hard_off",
      detail: "Live trading execution rejected. Olympus hard-off is active.",
      findings,
    };
  }

  // 2) Active Hera / registry critical findings
  for (const f of findings) {
    if (CRITICAL_SEVERITIES.has(f.severity)) {
      const code =
        f.severity === "honeypot"
          ? "honeypot"
          : f.severity === "scam"
            ? "scam"
            : f.severity === "malicious_contract"
              ? "malicious_contract"
              : f.source === "hera"
                ? "hera_veto"
                : "critical_warning";
      return {
        allowed: false,
        action: "reject",
        code,
        detail: `Security veto (${f.severity}) from ${f.source}: ${f.reasons.join("; ")}`,
        findings,
      };
    }
    if (f.severity === "unverified" || f.severity === "contradictory") {
      return decisionFromSeverity(f.severity, `Paused pending verification: ${f.reasons.join("; ")}`, findings);
    }
  }

  // 3) A2A Hera veto messages (durable bus)
  const a2aVeto = listA2A(input.userId).find(
    (m) =>
      m.kind === "veto" &&
      m.body.includes(input.mint) &&
      /HERA_SECURITY_VETO|honeypot|scam|malicious|critical/i.test(m.body),
  );
  if (a2aVeto) {
    const sev = classifySecurityText(a2aVeto.body);
    if (CRITICAL_SEVERITIES.has(sev) || sev === "unverified" || sev === "contradictory") {
      return {
        ...decisionFromSeverity(sev === "info" ? "critical" : sev, `A2A Hera veto: ${a2aVeto.body}`, findings),
        code: "hera_veto",
        allowed: false,
        action: CRITICAL_SEVERITIES.has(sev) || sev === "info" ? "reject" : "pause_verify",
      };
    }
  }

  // 4) SyNScan / buyGate screen
  if (input.requireScreen && !input.screen) {
    return {
      allowed: false,
      action: "pause_verify",
      code: "missing_security",
      detail: "Missing required SyNScan security screen — fail closed.",
      findings,
    };
  }
  if (input.screen) {
    if (!input.screen.allowed) {
      const sev = classifySecurityText(input.screen.reasons.join(" ") + " " + input.screen.note);
      const critical = CRITICAL_SEVERITIES.has(sev) || input.screen.reasons.some((r) =>
        /honeypot|freeze|non_transferable|closable|transfer_hook|scam/i.test(r),
      );
      return {
        allowed: false,
        action: critical || sev === "unverified" ? (sev === "unverified" ? "pause_verify" : "reject") : "reject",
        code: input.screen.reasons.includes("screening_unavailable") || input.screen.reasons.includes("no_current_record")
          ? "unverified"
          : "synscan_block",
        detail: `SyNScan blocked: ${input.screen.note}`,
        findings,
      };
    }
  }

  // 5) Capital / risk engine when rules provided
  if (input.rules && input.walletSol != null && input.proposedAmountSol != null) {
    const risk = evaluateTradeRisk({
      rules: input.rules,
      walletSol: input.walletSol,
      openNotionalSol: input.openNotionalSol ?? 0,
      openPositions: input.openPositions ?? 0,
      realizedPnlDaySol: input.realizedPnlDaySol ?? 0,
      realizedPnlWeekSol: input.realizedPnlDaySol ?? 0,
      proposedSide: "buy",
      proposedMint: input.mint,
      proposedAmountSol: input.proposedAmountSol,
      estimatedSlippageBps: input.estimatedSlippageBps ?? 0,
      estimatedNetworkFeeSol: input.estimatedNetworkFeeSol ?? 0,
      estimatedTradingFeeSol: input.estimatedTradingFeeSol ?? 0,
      estimatedLiquidityUsd: input.estimatedLiquidityUsd ?? null,
      platformId: input.platformId || "simulate",
      isCopyTrade: input.isCopyTrade,
    });
    if (!risk.allowed) {
      const capital = risk.reasons.some((r) => /capital|ceiling|50%/i.test(r));
      return {
        allowed: false,
        action: "reject",
        code: capital ? "capital_limit" : "risk_engine",
        detail: risk.skippedTradeExplanation || risk.reasons.join(" "),
        findings,
      };
    }
    if ((input.rules.maxCapitalAllocationPct || 0) > HARD_MAX_EXPOSURE_PCT) {
      return {
        allowed: false,
        action: "reject",
        code: "capital_limit",
        detail: `Capital allocation exceeds hard max ${HARD_MAX_EXPOSURE_PCT}%.`,
        findings,
      };
    }
  }

  return {
    allowed: true,
    action: "allow_paper",
    code: "ok",
    detail: "Deterministic security gate cleared for paper/simulation only.",
    findings,
  };
}
