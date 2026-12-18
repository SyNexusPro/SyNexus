import type { PaperExitRecord } from "../../lib/server/alexis/paperDeskLoop.js";

// Pre-trail ledgers put both costs in feesSol; don't misrepresent that number as fees alone.
type Exit = Omit<PaperExitRecord, "peakNetPct" | "slippageSol"> &
  Partial<Pick<PaperExitRecord, "peakNetPct" | "slippageSol">>;

export function closedBook(exits: readonly Exit[], budgetSol: number) {
  if (!Number.isFinite(budgetSol) || budgetSol <= 0) throw new Error("Missing opening paper balance");
  let equity = budgetSol, peak = budgetSol, drawdown = 0;
  let wins = 0, losses = 0, flat = 0, gains = 0, lost = 0;
  let fees = 0, slip = 0, costsKnown = true;
  for (const e of exits) {
    if (e.feesSol == null || e.slippageSol == null) costsKnown = false;
    else { fees += e.feesSol; slip += e.slippageSol; }
    if (e.netPnlPct == null || !Number.isFinite(e.netPnlPct) ||
      e.amountSol == null || !Number.isFinite(e.amountSol) || e.amountSol <= 0) continue;
    const pnl = e.netPnlPct * e.amountSol / 100;
    equity += pnl;
    peak = Math.max(peak, equity);
    drawdown = Math.max(drawdown, 100 * (peak - equity) / peak);
    if (pnl > 0) { wins++; gains += pnl; }
    else if (pnl < 0) { losses++; lost -= pnl; }
    else flat++;
  }
  const scored = wins + losses + flat;
  return {
    scored, wins, losses, flat, unpriced: exits.length - scored,
    winRatePct: scored ? 100 * wins / scored : null,
    netSol: scored ? gains - lost : null,
    realizedMaxDrawdownPct: scored ? drawdown : null,
    profitFactor: lost > 0 ? gains / lost : null,
    avgWinSol: wins ? gains / wins : null,
    avgLossSol: losses ? -lost / losses : null,
    feesSol: costsKnown && exits.length ? fees : null,
    slippageSol: costsKnown && exits.length ? slip : null,
  };
}

export function describeBook(exits: readonly Exit[], budgetSol: number): string {
  const numeric = (v: number | null, unit = "", digits = 6) =>
    v == null ? "n/a" : `${v.toFixed(digits)}${unit}`;
  const describe = (rows: readonly Exit[]) => {
    const s = closedBook(rows, budgetSol);
    return `${s.scored} priced closes (${s.wins} wins, ${s.losses} losses, ${s.flat} flat), ${s.unpriced} unpriced. ` +
      `Win rate ${numeric(s.winRatePct, "%", 2)}; net ${numeric(s.netSol, " SOL")}; ` +
      `realized max drawdown ${numeric(s.realizedMaxDrawdownPct, "%", 4)}; profit factor ${numeric(s.profitFactor, "", 3)}; ` +
      `average win/loss (SOL) ${numeric(s.avgWinSol)} / ${numeric(s.avgLossSol)}; ` +
      `estimated fees/slippage (SOL) ${numeric(s.feesSol)} / ${numeric(s.slippageSol)}.`;
  };
  if (!exits.length) return "No recorded exits. Closed-trade metrics and round-trip costs are unavailable.";
  const symbol = (e: Exit) => e.asset ?? e.mint;
  const assets = [...new Set(exits.map(symbol))];
  return [
    describe(exits),
    ...assets.map(asset => `- ${asset}: ${describe(exits.filter(e => symbol(e) === asset))}`),
    "### All exits (observed marks, not guaranteed fills)",
    ...exits.map(e => `- ${e.at} ${symbol(e)} · net ${numeric(e.netPnlPct, "%", 4)} · ${e.reasons.join("; ") || "Trigger unavailable"}`),
  ].join("\n\n");
}
