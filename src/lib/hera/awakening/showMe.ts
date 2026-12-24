/** Allowlisted “show me” requests. Hera may open a lesson. She may not trade or change security. */

const ROUTES: { id: string; test: RegExp }[] = [
  { id: "synscan", test: /\b(scan|scanner|synscan|contract|risk score|honeypot|rug)\b/i },
  { id: "scam-awareness", test: /\b(scam|phishing|drain(ing)?|fake support)\b/i },
  { id: "wallet", test: /\b(wallet|send sol|send solana|receive|seed|recovery phrase|private key)\b/i },
  { id: "charts", test: /\b(chart|candlestick|candle|ohlc)\b/i },
  { id: "fees-and-swaps", test: /\b(gas|network fee|swap|slippage|dex|cex)\b/i },
  { id: "defi-plain", test: /\b(defi|staking|yield|apy|smart contract|nft)\b/i },
  { id: "crypto-basics", test: /\b(crypto basics|blockchain|what is (a )?token|coin vs token|bitcoin|ethereum|solana|stablecoin)\b/i },
  { id: "community", test: /\b(social|wire|forge|community|post)\b/i },
  { id: "copy-trading", test: /\b(copy trading|copy trade|alexis|automated trading|automated trade)\b/i },
  { id: "practice-desk", test: /\b(practice desk|paper trade|practice balance|simulate trade)\b/i },
  { id: "trading", test: /\b(trad(e|ing)|position size|fomo|dca)\b/i },
  { id: "security", test: /\b(security|password|two-factor|2fa|notification|privacy)\b/i },
  { id: "membership", test: /\b(membership|pantheon|next level|subscription|trial)\b/i },
  { id: "dashboard", test: /\b(dashboard|home|desk)\b/i },
];

export function matchShowMe(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed) return null;
  // Ordinary questions stay on the conversation. Lessons open only for an explicit show/teach ask,
  // or when the user addresses Hera and asks how to do a product task.
  const asksShow = /\b(show me|teach me|take me|walk me|break( it)? down)\b/i.test(trimmed);
  const heraHow =
    /\bhera\b/i.test(trimmed) &&
    /\b(show me|teach me|how do i|how to|take me|explain|walk me|break( it)? down)\b/i.test(trimmed);
  if (!asksShow && !heraHow) return null;
  for (const route of ROUTES) {
    if (route.test.test(trimmed)) return route.id;
  }
  return null;
}
