/**
 * Single source of truth for Hera / Titan OpenAI model pins.
 * Keep these on OpenAI’s newest active generation at all times.
 * Env vars still win when set (HERA_OPENAI_MODEL, OPENAI_REALTIME_MODEL, …)
 * so production can hot-pin without a redeploy — but defaults must track tip-of-line.
 *
 * Current tip (Dec 2026): realtime-2.1 · live-1.1 · chat 6.2-sol · free 6.1-terra.
 * Deprecated fallbacks stay last in ladders only for graceful degrade.
 */

/** Live voice (WebRTC full-duplex). */
export const HERA_LIVE_MODEL = "gpt-live-1.1";

/** Realtime voice session (SDP / client_secrets). */
export const HERA_REALTIME_MODEL = "gpt-realtime-2.1";

/** Faster/cheaper realtime fallback. */
export const HERA_REALTIME_MODEL_MINI = "gpt-realtime-2.1-mini";

/** Primary text brain for Hera / Pro chat. */
export const HERA_CHAT_MODEL = "gpt-6.2-sol";

/** Guest / free-tier text. */
export const HERA_CHAT_MODEL_FREE = "gpt-6.1-terra";

/** Hard reasoning pass when HERA_REASONING_MODEL is unset. */
export const HERA_REASONING_MODEL = "gpt-6.2-astra";

/** Prefer newest first; env override injected by callers (wins when set). */
export function realtimeModelLadder(envModel?: string): string[] {
  return dedupe([
    envModel,
    HERA_REALTIME_MODEL,
    HERA_REALTIME_MODEL_MINI,
    "gpt-realtime-2", // deprecated Jun 2027 — last-resort only
    "gpt-realtime",
  ]);
}

export function liveModelLadder(envModel?: string): string[] {
  const preferred =
    envModel && envModel.toLowerCase().includes("live") ? envModel : undefined;
  return dedupe([preferred, HERA_LIVE_MODEL, "gpt-live-1"]);
}

export function chatModelLadder(envModel?: string, free = false): string[] {
  if (free) {
    return dedupe([envModel, HERA_CHAT_MODEL_FREE, "gpt-6-luna", HERA_CHAT_MODEL]);
  }
  return dedupe([envModel, HERA_CHAT_MODEL, HERA_REASONING_MODEL, HERA_CHAT_MODEL_FREE]);
}

function dedupe(values: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  }
  return out;
}
