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
  { id: "marin", label: "1 · Marin", note: "Warm American alto — clearest quality" },
  { id: "gleam", label: "2 · Gleam", note: "North American, clear and bright" },
  { id: "coral", label: "3 · Coral", note: "Clear feminine — good for cool composure" },
  { id: "shimmer", label: "4 · Shimmer", note: "Softer contralto, soothing — blend base" },
  { id: "sage", label: "5 · Sage", note: "Lighter feminine, expressive" },
  { id: "alloy", label: "6 · Alloy", note: "Smokier husky alto — closest Cortana grit" },
  { id: "willow", label: "7 · Willow", note: "Irish, soft feminine" },
  { id: "quartz", label: "8 · Quartz", note: "Australian, crisp feminine — blend edge" },
  { id: "delta", label: "9 · Delta", note: "Southern US, relaxed feminine" },
  { id: "halo", label: "10 · Halo", note: "British feminine" },
];

export const HERA_VOICE_IDS: readonly string[] = HERA_VOICE_OPTIONS.map((v) => v.id);

/** Soft Shimmer base with Quartz crispness in delivery (owner pick: 4 × 8). */
export const HERA_DEFAULT_VOICE = "shimmer";

/** Returns the voice if it is on the allowlist, otherwise null. */
export function normalizeHeraVoice(value: string | null | undefined): string | null {
  const raw = value?.trim().toLowerCase();
  if (!raw) return null;
  return HERA_VOICE_IDS.includes(raw) ? raw : null;
}
