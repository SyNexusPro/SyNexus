/**
 * Selectable GPT-Live / Realtime voices for Hera. Voice is a session-startup field, so
 * changing it restarts the live session.
 *
 * Feminine-presenting only in the owner picker — these are OpenAI timbres, not
 * impersonations of any character or real person.
 */

export type HeraVoiceOption = {
  /** OpenAI API voice name sent as `audio.output.voice`. */
  id: string;
  label: string;
  /** Short description of the timbre, for the picker. */
  note: string;
};

/** Ten feminine voices — pick by number with the owner. */
export const HERA_VOICE_OPTIONS: readonly HeraVoiceOption[] = [
  { id: "marin", label: "1 · Marin", note: "Hera default — warm mid-range, clear, steerable" },
  { id: "coral", label: "2 · Coral", note: "Warm composure — good TTS twin" },
  { id: "ballad", label: "3 · Ballad", note: "Smooth, melodic feminine" },
  { id: "shimmer", label: "4 · Shimmer", note: "Softer, brighter feminine" },
  { id: "sage", label: "5 · Sage", note: "Lighter, contemplative" },
  { id: "alloy", label: "6 · Alloy", note: "Smokier husky alto" },
  { id: "gleam", label: "7 · Gleam", note: "North American, clear and bright" },
  { id: "willow", label: "8 · Willow", note: "Irish, soft feminine" },
  { id: "delta", label: "9 · Delta", note: "Southern US, relaxed feminine" },
  { id: "halo", label: "10 · Halo", note: "British feminine" },
];

export const HERA_VOICE_IDS: readonly string[] = HERA_VOICE_OPTIONS.map((v) => v.id);

/** Smooth confident mid-range Hera — Marin + sultry-smart delivery instructions. */
export const HERA_DEFAULT_VOICE = "marin";

/** Returns the voice if it is on the allowlist, otherwise null. */
export function normalizeHeraVoice(value: string | null | undefined): string | null {
  const raw = value?.trim().toLowerCase();
  if (!raw) return null;
  return HERA_VOICE_IDS.includes(raw) ? raw : null;
}
