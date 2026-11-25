import { scanWithHeraShield } from "../services/heraShieldClient";

export type SentinelScanStatus =
  | "safe"
  | "warning"
  | "danger"
  | "unknown"
  | "not_scanned";

export type SentinelSignal = {
  code: string;
  weight: number;
  detail?: string;
};

export type SentinelScanResult = {
  status: SentinelScanStatus;
  score: number | null;
  provider: string | null;
  checkedAt: string | null;
  signals: SentinelSignal[];
};

export type UserRiskInput = {
  userId: string;
  accountCreatedAt?: string;
  duplicatePostCount?: number;
  postsLastHour?: number;
  commentsLastHour?: number;
  followsLastHour?: number;
  reportCount?: number;
  violationCount?: number;
};

export type PostRiskInput = {
  authorId: string;
  body: string;
  urls: string[];
  walletAddresses: string[];
  contractAddresses: string[];
  mentionCount: number;
};

function mapVerdict(verdict: "allow" | "block" | "review"): SentinelScanStatus {
  if (verdict === "block") return "danger";
  if (verdict === "review") return "warning";
  return "safe";
}

/**
 * Hera Shield adapter — free/heuristic + owned Solana intel. No paid vision APIs.
 */
export async function scanUrl(url: string): Promise<SentinelScanResult> {
  try {
    const result = await scanWithHeraShield({ body: url, scanProjects: false });
    return {
      status: mapVerdict(result.content.verdict),
      score: result.content.score,
      provider: "hera-shield",
      checkedAt: result.content.scannedAt,
      signals: result.content.findings.map((f) => ({
        code: f.code,
        weight: f.severity === "critical" ? 90 : f.severity === "high" ? 60 : 30,
        detail: f.detail,
      })),
    };
  } catch {
    return {
      status: "unknown",
      score: null,
      provider: "hera-shield",
      checkedAt: new Date().toISOString(),
      signals: [{ code: "scan_failed", weight: 0, detail: "Shield request failed." }],
    };
  }
}

export async function scanWalletAddress(
  address: string,
  _chain?: string,
): Promise<SentinelScanResult> {
  return scanUrl(address);
}

export async function scanContractAddress(
  address: string,
  _chain?: string,
): Promise<SentinelScanResult> {
  try {
    const result = await scanWithHeraShield({
      body: `Contract review ${address}`,
      scanProjects: true,
    });
    const project = result.projects[0];
    const band = project?.riskBand ?? "INSUFFICIENT_DATA";
    const status: SentinelScanStatus =
      band === "CRITICAL" || band === "HIGH"
        ? "danger"
        : band === "ELEVATED"
          ? "warning"
          : band === "LOW"
            ? "safe"
            : "unknown";
    return {
      status,
      score: result.content.score,
      provider: "hera-shield",
      checkedAt: result.content.scannedAt,
      signals: [
        ...result.content.findings.map((f) => ({
          code: f.code,
          weight: 40,
          detail: f.detail,
        })),
        ...(project?.warnings ?? []).map((detail, i) => ({
          code: `project_${i}`,
          weight: 35,
          detail,
        })),
        {
          code: "advisory_only",
          weight: 0,
          detail: "Advisory only — no cryptocurrency is certified safe.",
        },
      ],
    };
  } catch {
    return {
      status: "not_scanned",
      score: null,
      provider: null,
      checkedAt: null,
      signals: [],
    };
  }
}

export async function calculateUserRisk(
  _input: UserRiskInput,
): Promise<SentinelScanResult> {
  return {
    status: "unknown",
    score: null,
    provider: "hera-shield",
    checkedAt: new Date().toISOString(),
    signals: [{ code: "user_risk_deferred", weight: 0, detail: "User risk scoring uses trust tables + reports." }],
  };
}

export async function calculatePostRisk(
  input: PostRiskInput,
): Promise<SentinelScanResult> {
  try {
    const result = await scanWithHeraShield({
      body: input.body,
      scanProjects: input.contractAddresses.length > 0,
    });
    return {
      status: mapVerdict(result.content.verdict),
      score: result.content.score,
      provider: "hera-shield",
      checkedAt: result.content.scannedAt,
      signals: result.content.findings.map((f) => ({
        code: f.code,
        weight: f.severity === "critical" ? 90 : f.severity === "high" ? 60 : 25,
        detail: f.detail,
      })),
    };
  } catch {
    return {
      status: "unknown",
      score: null,
      provider: "hera-shield",
      checkedAt: new Date().toISOString(),
      signals: [],
    };
  }
}
