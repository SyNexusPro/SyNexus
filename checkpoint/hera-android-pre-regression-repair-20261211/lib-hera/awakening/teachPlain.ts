/**
 * Hera's plain-language teaching pattern.
 * Every CrYpt Academy answer should feel like a patient walkthrough, not jargon.
 */

export type PlainBreakdown = {
  /** Everyday name for the idea. */
  plain: string;
  /** One simple meaning sentence. */
  meaning: string;
  /** Why a newcomer should care. */
  why: string;
  /** SyNexus-safe tip. Never invents prices or unlocks access. */
  tip: string;
};

/** Build the spoken / caption form Hera uses for beginners. */
export function breakItDown(parts: PlainBreakdown): string {
  return [
    `Let me break that down.`,
    `In plain words: ${parts.plain}`,
    `That means ${parts.meaning}`,
    `Why it matters: ${parts.why}`,
    `In SyNexus: ${parts.tip}`,
  ].join(" ");
}

/** Shorter form for advanced learners who already know the terms. */
export function breakItDownShort(parts: PlainBreakdown): string {
  return `${parts.plain} ${parts.tip}`;
}

export function isTeachRequest(text: string): boolean {
  return (
    /\b(what is|what's|whats|explain|eli5|break( it)? down|in simple (terms|words)|like i('?m| am) (five|new)|teach me|how does|how do|mean(s)?)\b/i.test(
      text,
    ) || /\?$/.test(text.trim())
  );
}
