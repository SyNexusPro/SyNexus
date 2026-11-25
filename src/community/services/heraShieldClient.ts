import { authHeaders } from "../../lib/authSession";
import type { CommunityMediaKind } from "./communityMedia";

export type ShieldProjectRisk = {
  mint: string;
  advisoryOnly: true;
  safetyClearance: false;
  scamVerdict: null;
  riskBand: string;
  summary: string;
  warnings: string[];
  unmeasured: string[];
};

export type ShieldScanResponse = {
  ok: boolean;
  content: {
    verdict: "allow" | "block" | "review";
    score: number;
    findings: { code: string; severity: string; detail: string }[];
    advisoryOnly: true;
    safetyClearance: false;
    scannedAt: string;
  };
  projects: ShieldProjectRisk[];
  note: string;
};

export async function scanWithHeraShield(input: {
  body: string;
  hasMedia?: boolean;
  mediaKind?: CommunityMediaKind | null;
  scanProjects?: boolean;
  signal?: AbortSignal;
}): Promise<ShieldScanResponse> {
  const response = await fetch("/api/community/shield", {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      body: input.body,
      hasMedia: Boolean(input.hasMedia),
      mediaKind: input.mediaKind ?? null,
      scanProjects: input.scanProjects !== false,
    }),
    signal: input.signal,
  });
  if (!response.ok) {
    const err = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(err?.error || `Hera Shield unavailable (${response.status}).`);
  }
  return (await response.json()) as ShieldScanResponse;
}
