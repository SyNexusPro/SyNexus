const HERA_MENTION = /(?:^|[\s(,])@hera\b/i;

export function mentionsHera(text: string): boolean {
  return HERA_MENTION.test(text);
}

export function stripHeraMention(text: string): string {
  return text.replace(/@hera\b/gi, "").replace(/\s{2,}/g, " ").trim();
}
