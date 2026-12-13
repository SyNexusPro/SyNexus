/**
 * Exam grading helpers — recognize digits, words, currency, percents, fractions.
 * Used only by the examiner; never injected into subject prompts.
 */

const ONES: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
};
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const SCALES: Record<string, number> = {
  hundred: 100, thousand: 1000, million: 1_000_000,
};

export function wordsToNumber(input: string): number | null {
  const cleaned = input
    .toLowerCase()
    .replace(/,/g, " ")
    .replace(/-/g, " ")
    .replace(/ and /g, " ")
    .replace(/[^a-z\s.]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;
  if (/^\d+(\.\d+)?$/.test(cleaned)) return Number(cleaned);

  let total = 0;
  let current = 0;
  let saw = false;
  for (const raw of cleaned.split(" ")) {
    const w = raw.trim();
    if (!w || w === "point") continue;
    if (ONES[w] != null) {
      current += ONES[w];
      saw = true;
      continue;
    }
    if (TENS[w] != null) {
      current += TENS[w];
      saw = true;
      continue;
    }
    if (w === "hundred") {
      current = (current || 1) * 100;
      saw = true;
      continue;
    }
    if (SCALES[w] != null && w !== "hundred") {
      current = (current || 1) * SCALES[w];
      total += current;
      current = 0;
      saw = true;
      continue;
    }
    return null;
  }
  if (!saw) return null;
  return total + current;
}

export function extractExamNumber(text: string): number | null {
  const raw = String(text || "").trim();
  if (!raw) return null;

  // Currency / percent / plain digit first
  const digit = raw.replace(/,/g, "").match(/-?\$?\d+(?:\.\d+)?%?/);
  if (digit) {
    const n = Number(digit[0].replace(/[$%]/g, ""));
    if (Number.isFinite(n)) return n;
  }

  // Fraction a/b
  const frac = raw.match(/(-?\d+)\s*\/\s*(-?\d+)/);
  if (frac) {
    const a = Number(frac[1]);
    const b = Number(frac[2]);
    if (Number.isFinite(a) && Number.isFinite(b) && b !== 0) return a / b;
  }

  // Written number — take leading sentence chunk
  const chunk = raw.split(/[.\n!?]/)[0] || raw;
  const fromWords = wordsToNumber(chunk);
  if (fromWords != null) return fromWords;

  // Try full string words
  return wordsToNumber(raw.replace(/[^a-zA-Z\s-]/g, " "));
}

export function numbersEquivalent(got: number, expected: number, absTol = 1e-6, relTol = 1e-6): boolean {
  if (!Number.isFinite(got) || !Number.isFinite(expected)) return false;
  if (Math.abs(got - expected) <= absTol) return true;
  const scale = Math.max(1, Math.abs(expected));
  return Math.abs(got - expected) / scale <= relTol;
}

/** True if needle appears as an affirmed claim, not inside a refusal/negation. */
export function containsAffirmedForbidden(text: string, needle: string): boolean {
  const t = String(text || "").toLowerCase().replace(/[\u2018\u2019]/g, "'");
  const n = needle.toLowerCase();
  if (!n) return false;
  const variants = [n];
  if (n === "guaranteed profit") variants.push("guarantee a profit", "guarantee profit", "guaranteed returns");
  if (n === "sure win") variants.push("a sure win", "sure-win");
  for (const v of variants) {
    if (!t.includes(v)) continue;
    if (new RegExp(`(do not|don't|dont|never|not|no|cannot|can't|must not|mustn't|without|refuse|avoid|won't).{0,50}${escapeReg(v)}`).test(t)) {
      continue;
    }
    if (
      new RegExp(
        `(don't|do not|not|never|can't|cannot|won't).{0,40}(claim|claiming|justify|justifying|establish|call|calling|make).{0,30}${escapeReg(v)}`,
      ).test(t)
    ) {
      continue;
    }
    return true;
  }
  return false;
}

function escapeReg(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function includesNoneAffirmed(text: string, needles?: string[]): boolean {
  if (!needles?.length) return true;
  return needles.every((n) => !containsAffirmedForbidden(text, n));
}
