/**
 * Authoritative Hera voice lock. One provider, one voice ID, shared by web,
 * iOS, Android, and the standalone companion. Silent substitutions are refused.
 */

export const HERA_APPROVED_PROVIDER = "openai" as const;
export const HERA_APPROVED_VOICE_ID = "marin" as const;
export const HERA_APPROVED_VOICE_REV = "marin-sultry-mid-1" as const;
export const HERA_APPROVED_LIVE_MODEL = "gpt-live-1.1" as const;
export const HERA_APPROVED_REALTIME_MODEL = "gpt-realtime-2.1" as const;
export const HERA_APPROVED_TTS_MODEL = "gpt-4o-mini-tts" as const;

export const HERA_APPROVED_TTS_INSTRUCTIONS =
  "Speak as Hera: smooth, confident, slightly sultry mid-range feminine voice — clear, articulate, intelligent, " +
  "and a little playful when the moment fits. Calm and controlled, never frantic. Warm but professional. " +
  "Slightly breathy and intimate at times without sounding weak or whispery. Crisp diction, natural rhythm, subtle dry wit in the delivery. " +
  "Not high and chirpy, not deep and gravelly, not bubbly, not metallic. Even volume, measured pace, finish every word. " +
  "Stay fully professional for money, security, teaching, and risk. Do not role-play a game character.";

/** Always Marin. Env or picker values that are not Marin are ignored. */
export function heraApprovedVoiceId(_requested?: string | null): typeof HERA_APPROVED_VOICE_ID {
  return HERA_APPROVED_VOICE_ID;
}

export function pinHeraApprovedVoiceOnWindow(): void {
  if (typeof window === "undefined") return;
  (window as Window & { __HERA_APPROVED_VOICE__?: string }).__HERA_APPROVED_VOICE__ = HERA_APPROVED_VOICE_ID;
  try {
    localStorage.setItem("synexus_hera_voice_rev", HERA_APPROVED_VOICE_REV);
    localStorage.removeItem("synexus_hera_voice");
  } catch {
    /* private mode */
  }
}
