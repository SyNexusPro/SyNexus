/**
 * Fill simulator for paper research. An order lands late, at a different price, or not at all.
 * Favourable movement is never credited, so results lean pessimistic.
 */
export type FillSettings = {
  toleranceBps: number; maxToleranceBps: number; poolLossPct: number; platformFeeBps: number; networkPct: number;
  /** Standard deviation of price movement between quote and landing, percent. */
  latePct: number;
  /** Assumed share of orders the network drops for reasons unrelated to price. */
  dropRate: number;
};
export type Fill = { filled: boolean; attempts: number; failed: number; feesPct: number; slippagePct: number; poolPct: number };

export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** One side of a trade. Entries give up after three tries. Exits keep going and may widen to the maximum tolerance. */
export function simulateFill(side: "entry" | "exit", s: FillSettings, volScale: number, random: () => number): Fill {
  const limit = side === "entry" ? 3 : 12;
  let moved = 0, fees = 0, failed = 0;
  for (let attempt = 1; attempt <= limit; attempt += 1) {
    fees += s.networkPct;
    const late = s.latePct * volScale * Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const tolerance = (side === "exit" && attempt > 1 ? s.maxToleranceBps : s.toleranceBps) / 100;
    if (random() < s.dropRate || late > tolerance) {
      failed += 1;
      moved += late;
      continue;
    }
    return { filled: true, attempts: attempt, failed, feesPct: fees + s.platformFeeBps / 100, slippagePct: Math.max(0, moved + Math.max(0, late)), poolPct: (s.poolLossPct / 2) * volScale };
  }
  return { filled: false, attempts: limit, failed, feesPct: fees, slippagePct: 0, poolPct: 0 };
}
