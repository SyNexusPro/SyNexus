/**
 * Single source of truth for Hera / Titan / Alexis OpenAI (+ TTS) model pins.
 * Keep these on OpenAI’s newest active generation at all times.
 * Env vars still win when set (HERA_OPENAI_MODEL, OPENAI_REALTIME_MODEL, …)
 * so production can hot-pin without a redeploy — but defaults must track tip-of-line.
 *
 * Current tip (Dec 2026): realtime-2.1 · live-1.1 · chat 6.2-sol · free 6.1-terra ·
 * STT gpt-4o-transcribe · TTS gpt-4o-mini-tts · embeddings text-embedding-3-small.
 * Deprecated fallbacks stay last in ladders only for graceful degrade.
 */

/** Live voice (WebRTC full-duplex). */
export const HERA_LIVE_MODEL = "gpt-live-1.1";

/** Realtime voice session (SDP / client_secrets). */
export const HERA_REALTIME_MODEL = "gpt-realtime-2.1";

/** Faster/cheaper realtime fallback. */
export const HERA_REALTIME_MODEL_MINI = "gpt-realtime-2.1-mini";

/** Primary text brain for Hera / Pro chat / Alexis assist. */
export const HERA_CHAT_MODEL = "gpt-6.2-sol";

/** Guest / free-tier text. */
export const HERA_CHAT_MODEL_FREE = "gpt-6.1-terra";

/** Hard reasoning pass when HERA_REASONING_MODEL is unset. */
export const HERA_REASONING_MODEL = "gpt-6.2-astra";

/** Realtime / live input transcription (prefer full quality over mini). */
export const HERA_TRANSCRIBE_MODEL = "gpt-4o-transcribe";

/** Cheaper STT fallback. */
export const HERA_TRANSCRIBE_MODEL_MINI = "gpt-4o-mini-transcribe";

/** OpenAI speech synthesis fallback when ElevenLabs is unset. */
export const HERA_TTS_MODEL = "gpt-4o-mini-tts";

/** ElevenLabs streaming / batch TTS. */
export const HERA_ELEVENLABS_MODEL = "eleven_turbo_v2_5";

/**
 * Memory embeddings — keep dimension-stable with existing hera_memory rows.
 * Do not switch to *-large without a re-embed migration.
 */
export const HERA_EMBEDDING_MODEL = "text-embedding-3-small";

/** Alexis conversational assist defaults to the same tip-of-line chat brain as Hera. */
export const ALEXIS_ASSIST_MODEL_DEFAULT = HERA_CHAT_MODEL;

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

export function transcribeModelLadder(envModel?: string): string[] {
  return dedupe([
    envModel,
    HERA_TRANSCRIBE_MODEL,
    HERA_TRANSCRIBE_MODEL_MINI,
    "whisper-1",
  ]);
}

export function alexisAssistModel(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.ALEXIS_ASSIST_MODEL?.trim() ||
    env.HERA_OPENAI_MODEL?.trim() ||
    env.OPENAI_MODEL_HERA?.trim() ||
    ALEXIS_ASSIST_MODEL_DEFAULT
  );
}

export function heraEmbeddingModel(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.HERA_EMBEDDING_MODEL?.trim() || env.OPENAI_EMBEDDING_MODEL?.trim() || HERA_EMBEDDING_MODEL;
}

export function heraTtsModel(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.OPENAI_TTS_MODEL?.trim() || HERA_TTS_MODEL;
}

export function heraElevenLabsModel(
  env: Record<string, string | undefined> = process.env,
): string {
  return env.ELEVENLABS_MODEL_ID?.trim() || HERA_ELEVENLABS_MODEL;
}

export function heraTranscribeModel(
  env: Record<string, string | undefined> = process.env,
): string {
  return (
    env.OPENAI_STT_MODEL?.trim() ||
    env.HERA_TRANSCRIBE_MODEL?.trim() ||
    HERA_TRANSCRIBE_MODEL
  );
}

function dedupe(values: (string | undefined)[]): string[] {
  const out: string[] = [];
  for (const value of values) {
    const trimmed = value?.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  }
  return out;
}
