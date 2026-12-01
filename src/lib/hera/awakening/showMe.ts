/** Allowlisted “show me” requests. Hera may open a lesson. She may not trade or change security. */

const ROUTES: { id: string; test: RegExp }[] = [
  { id: "synscan", test: /\b(scan|scanner|synscan|contract|risk score|honeypot|rug)\b/i },
  { id: "wallet", test: /\b(wallet|send sol|send solana|receive|seed|recovery phrase|private key)\b/i },
  { id: "charts", test: /\b(chart|candlestick|candle|market cap|liquidity|volume)\b/i },
  { id: "community", test: /\b(social|wire|forge|community|post)\b/i },
  { id: "copy-trading", test: /\b(copy trading|copy trade|alexis|automated trading|automated trade)\b/i },
  { id: "trading", test: /\b(trad(e|ing)|position size|fee)\b/i },
  { id: "security", test: /\b(security|password|two-factor|2fa|notification|privacy)\b/i },
  { id: "membership", test: /\b(membership|pantheon|next level|subscription|trial)\b/i },
  { id: "dashboard", test: /\b(dashboard|home|desk)\b/i },
];

export function matchShowMe(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  const asks =
    /\b(show me|teach me|how do i|how to|take me|explain|walk me)\b/i.test(trimmed) ||
    /\bhera\b/i.test(trimmed);
  if (!asks) return null;
  for (const route of ROUTES) {
    if (route.test.test(trimmed)) return route.id;
  }
  return null;
}
