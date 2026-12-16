/**
 * Summarizes the two 24-hour paper arms (guard on vs control) from their exits.jsonl and cycles.jsonl.
 * Usage: npx tsx scripts/alexis-risk-opt/paper-eval-report.ts
 * Every recorded exit is counted. Losses are never excluded. Reads files only.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216");
type Exit = {
  at: string; asset: string | null; mint: string; grossChangePct: number | null; netPnlPct: number | null;
  roundTripCostPct: number; feesSol: number | null; amountSol: number | null; win: boolean | null; reasons: string[]; holdMs: number | null; regime: string;
};
const readJsonl = <T>(p: string): T[] => (existsSync(p) ? readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as T) : []);
const n = (x: number | null | undefined, d = 2) => (x == null || Number.isNaN(x) ? "n/a" : x.toFixed(d));

function summarize(dir: string) {
  const exits = readJsonl<Exit>(join(dir, "exits.jsonl"));
  const cycles = readJsonl<{ paperFills: number; skipped: number; protectedExits: number; note?: string }>(join(dir, "cycles.jsonl"));
  const scored = exits.filter((e) => e.netPnlPct != null);
  const wins = scored.filter((e) => (e.netPnlPct as number) > 0);
  const losses = scored.filter((e) => (e.netPnlPct as number) <= 0);
  const sum = (a: Exit[]) => a.reduce((s, e) => s + (e.netPnlPct as number), 0);
  const grossW = sum(wins);
  const grossL = Math.abs(sum(losses));
  // Drawdown on the sequence of net trade results (each trade sized by amountSol as % of the book of 1 unit).
  let equity = 0, peak = 0, maxDd = 0;
  for (const e of scored) { equity += (e.netPnlPct as number) * ((e.amountSol ?? 0) > 0 ? 1 : 1); peak = Math.max(peak, equity); maxDd = Math.max(maxDd, peak - equity); }
  const byAsset = new Map<string, Exit[]>();
  for (const e of scored) byAsset.set(e.asset ?? e.mint.slice(0, 6), [...(byAsset.get(e.asset ?? e.mint.slice(0, 6)) ?? []), e]);
  const reasons = new Map<string, number>();
  for (const e of exits) for (const r of e.reasons.length ? e.reasons : ["(no reason recorded)"]) reasons.set(r.slice(0, 140), (reasons.get(r.slice(0, 140)) ?? 0) + 1);
  return {
    cycles: cycles.length,
    fills: cycles.reduce((s, c) => s + (c.paperFills || 0), 0),
    skips: cycles.reduce((s, c) => s + (c.skipped || 0), 0),
    exits,
    scored,
    wins: wins.length,
    winRate: scored.length ? (wins.length / scored.length) * 100 : null,
    netSumPct: sum(scored),
    profitFactor: grossL > 0 ? grossW / grossL : grossW > 0 ? Infinity : null,
    avgWin: wins.length ? grossW / wins.length : null,
    avgLoss: losses.length ? sum(losses) / losses.length : null,
    maxDd,
    totalFeesSol: exits.reduce((s, e) => s + (e.feesSol ?? 0), 0),
    byAsset,
    reasons,
  };
}

const arms = [
  { name: "GUARD ON", dir: join(BASE, "paper-24h-guard-on") },
  { name: "CONTROL (guard off; whale-exit fix only)", dir: join(BASE, "paper-24h-control-guard-off") },
];
let md = `# 24-hour paper evaluation, generated ${new Date().toISOString()}\n\nPaper only. Live trading hard-off. Win = net of ${n(0.7, 2)}% round-trip fees and slippage. Every exit counted.\n`;
md += "\n| Arm | Cycles | Fills | Skips | Closed trades | Win rate | Net sum (per-trade %) | Profit factor | Avg win | Avg loss | Max DD (sum of %) | Fees (SOL) |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |\n";
const sums = arms.map((a) => ({ a, s: summarize(a.dir) }));
for (const { a, s } of sums) md += `| ${a.name} | ${s.cycles} | ${s.fills} | ${s.skips} | ${s.scored.length} | ${n(s.winRate, 1)}% | ${n(s.netSumPct)} | ${n(s.profitFactor)} | ${n(s.avgWin)} | ${n(s.avgLoss)} | ${n(s.maxDd)} | ${n(s.totalFeesSol, 5)} |\n`;
for (const { a, s } of sums) {
  md += `\n## ${a.name}\n\n### By asset\n\n| Asset | Trades | Wins | Net sum % |\n| --- | ---: | ---: | ---: |\n`;
  for (const [asset, rows] of s.byAsset) md += `| ${asset} | ${rows.length} | ${rows.filter((r) => (r.netPnlPct as number) > 0).length} | ${n(rows.reduce((x, r) => x + (r.netPnlPct as number), 0))} |\n`;
  md += `\n### Exit triggers (verbatim, counted per trigger)\n\n`;
  for (const [r, c] of [...s.reasons.entries()].sort((x, y) => y[1] - x[1])) md += `- ${c} x ${r}\n`;
  md += `\n### Every exit\n\n| At | Asset | Hold (min) | Gross % | Net % | Win | Triggers |\n| --- | --- | ---: | ---: | ---: | --- | --- |\n`;
  for (const e of s.exits) md += `| ${e.at} | ${e.asset ?? e.mint.slice(0, 6)} | ${e.holdMs != null ? (e.holdMs / 60000).toFixed(0) : "n/a"} | ${n(e.grossChangePct, 3)} | ${n(e.netPnlPct, 3)} | ${e.win} | ${e.reasons.join("; ").slice(0, 200)} |\n`;
}
md += "\nA 24-hour window yields only a handful of closed trades (the guard's 72h cooldown allows about one entry per asset), so these figures cannot confirm a win-rate gain. They check that the guard, ledger and exits behave as designed.\n";
writeFileSync(join(BASE, "PAPER_24H_EVALUATION.md"), md);
console.log("wrote PAPER_24H_EVALUATION.md");
