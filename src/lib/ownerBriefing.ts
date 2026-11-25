import { getAccessToken } from "./authSession";

export type OwnerBriefing = {
  spoken: string;
  detail: string;
};

const BRIEF_ASK =
  /\b(daily report|owner briefing|owner brief|business report|business analytics|how(?:'s| is) the (?:business|company)|subscription revenue)\b/i;

export function isOwnerBriefRequest(text: string): boolean {
  return BRIEF_ASK.test(text);
}

export type OwnerBriefResult =
  | { ok: true; spoken: string; detail: string }
  | { ok: false; message: string };

/** Owner-only. Returns null for everyone else, including when the server cannot verify the session. */
export async function fetchOwnerBrief(): Promise<OwnerBriefing | null> {
  const result = await fetchOwnerBriefDetailed();
  return result.ok ? { spoken: result.spoken, detail: result.detail } : null;
}

export async function fetchOwnerBriefDetailed(): Promise<OwnerBriefResult> {
  const token = await getAccessToken();
  if (!token) return { ok: false, message: "Sign in with the owner account for the briefing." };
  try {
    const response = await fetch("/api/owner/brief", {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(12_000),
    });
    if (response.status === 401 || response.status === 403) {
      return { ok: false, message: "Owner session required for the briefing." };
    }
    if (!response.ok) return { ok: false, message: `Owner briefing unavailable (${response.status}).` };
    const data = (await response.json()) as { spoken?: unknown; detail?: unknown };
    if (typeof data.spoken !== "string" || typeof data.detail !== "string") {
      return { ok: false, message: "Owner briefing returned an empty payload." };
    }
    if (!data.spoken.trim() || !data.detail.trim()) {
      return { ok: false, message: "Owner briefing was empty." };
    }
    return { ok: true, spoken: data.spoken, detail: data.detail };
  } catch {
    return { ok: false, message: "Owner briefing request failed." };
  }
}
