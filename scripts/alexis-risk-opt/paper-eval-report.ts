/**
 * Report the original comparison and isolated follow-up separately. Never join independent books.
 * Usage: npx tsx scripts/alexis-risk-opt/paper-eval-report.ts
 * The only output is the generated Markdown report.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describeBook } from "./closed-book.js";
import type { PaperExitRecord } from "../../lib/server/alexis/paperDeskLoop.js";

const BASE = join(process.cwd(), "docs/testing-reports/alexis-risk-opt-20261216");
const readJsonl = <T>(p: string): T[] => (existsSync(p) ? readFileSync(p, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as T) : []);

function summarize(dir: string) {
  const read = (file: string) => readFileSync(join(dir, file), "utf8");
  const s = JSON.parse(read("SUMMARY.json"));
  const start = JSON.parse(read("STARTED.json"));
  const cycles = readJsonl<{ at: string; paperFills: number; protectedExits: number }>(join(dir, "cycles.jsonl"));
  const exits = readJsonl<PaperExitRecord>(join(dir, "exits.jsonl"));
  const last = cycles.at(-1)?.at ?? start.startedAt;
  const matched = cycles.length === s.cycles && exits.length === s.protectedExits &&
    cycles.reduce((sum, c) => sum + c.paperFills, 0) === s.paperFills &&
    cycles.reduce((sum, c) => sum + c.protectedExits, 0) === exits.length;
  const status = read("STATUS.md");
  const state = !matched ? "Ledger mismatch — incomplete" :
    status.includes("24h window complete") && Date.parse(s.updatedAt) >= Date.parse(start.endsAt) ? "Window ended" :
    status.includes("Stopped early") || Date.now() - Date.parse(last) > 3 * start.intervalMs ? "Interrupted or stale" : "In progress";
  return [
    `**${state}** · ${s.cycles} cycles, ${s.paperFills} fills, ${s.skipped} skips, ${s.openPositions} open at last update, ${exits.length} recorded exits, ${s.errors} recorded errors.`,
    `Start ${start.startedAt} · last cycle ${last} · scheduled end ${start.endsAt}.`,
    `Opening book ${start.budgetSol} SOL. Live hard-off: ${s.liveHardOff === true && s.lockdown?.maySignOrBroadcast === false ? "confirmed" : "unverified"}.`,
    describeBook(exits, start.budgetSol),
    ...exits.map(e => `${e.at} · ${e.asset ?? e.mint} · held ${e.holdMs == null ? "n/a" : (e.holdMs / 60000).toFixed(1) + " min"} · gross ${e.grossChangePct ?? "unpriced"}% · win ${e.win ?? "unscored"}`),
    ...[...new Set(exits.flatMap(e => e.reasons))].map(r => `- ${exits.filter(e => e.reasons.includes(r)).length} × ${r}`),
  ].join("\n\n");
}

const control = join(BASE, "paper-24h-control-guard-off");
const controlSummary = JSON.parse(readFileSync(join(control, "SUMMARY.json"), "utf8"));
const verdict = Date.now() - Date.parse(controlSummary.updatedAt) > 360_000 &&
  Date.parse(controlSummary.updatedAt) < Date.parse(controlSummary.endsAt)
  ? `The control stopped updating after cycle ${controlSummary.cycles} with ${controlSummary.openPositions} unresolved position(s). No complete matched 24-hour comparison is possible.`
  : "The forward run alone cannot establish a ten-point win-rate improvement.";
let md = `# Alexis paper evaluation · ${new Date().toISOString()}

**Original comparison: inconclusive.** ${verdict} No settings promoted.

Only priced closes count. Net profit and realized drawdown use each trade's SOL size, not a sum of percentage returns. Costs are modeled at 0.50% fees plus 0.20% slippage round-trip. No unrealized marks are included.

## Original guarded desk

${summarize(join(BASE, "paper-24h-guard-on"))}

## Original control

${summarize(control)}
`;
const trial = join(BASE, "paper-24h-net-trail");
if (existsSync(join(trial, "SUMMARY.json"))) {
  md += `\n## Separate follow-up: 5% net activation, 60% retention\n\n8% stop. A +25% peak sets a +15% net trigger, not a guaranteed sale. Earlier safety exits still apply. This book started later and is not a matched control.\n\n${summarize(trial)}\n`;
}
const replayPath = join(BASE, "NET_TRAIL_REPLAY.json");
if (existsSync(replayPath)) {
  const { original, adjusted, method, initial } = JSON.parse(readFileSync(replayPath, "utf8"));
  const a = original.total, b = adjusted.total;
  const change = b.winRatePct - a.winRatePct;
  md += `\n## Completed historical replay · separate from forward trading

${method} Coinbase, September–December 2026. $${initial} split equally across 12 assets; each entry uses 25% of its asset's balance. Original 12% research stop, 0.25% fees and 0.10% slippage per side. The forward desk uses a flat 0.70-point round-trip estimate.

The trail changed ${b.changed} exits. Win rate moved from ${a.winRatePct.toFixed(2)}% to ${b.winRatePct.toFixed(2)}% (${change.toFixed(2)} percentage points vs +10 requested). Net results remained negative. No evidence of profitability or independent validation.

| Historical setting | Wins / closes | Net USD | Realized max drawdown | Profit factor | Average win / loss USD | Fees USD |
|---|---:|---:|---:|---:|---:|---:|
`;
  for (const [label, s] of [["Original", a], ["With net trail", b]] as const) {
    md += `| ${label} | ${s.wins} / ${s.closes} | ${s.netUsd.toFixed(2)} | ${s.realizedDrawdownPct.toFixed(2)}% | ${s.profitFactor.toFixed(3)} | ${s.meanWinUsd.toFixed(2)} / ${s.meanLossUsd.toFixed(2)} | ${s.feesUsd.toFixed(2)} |\n`;
  }
  md += "\n### Adjusted replay by asset\n\n| Asset | Wins / closes | Net USD | Changed exits |\n|---|---:|---:|---:|\n";
  for (const asset of Object.keys(adjusted.byAsset)) {
    const s = adjusted.byAsset[asset];
    md += `| ${asset} | ${s.wins} / ${s.closes} | ${s.netUsd.toFixed(2)} | ${s.changed} |\n`;
  }
  md += "\n[Every original and adjusted exit, including all losses and trigger text](NET_TRAIL_REPLAY.json). [Rolling forward results](paper-24h-net-trail/STATUS.md).\n";
}
writeFileSync(join(BASE, "PAPER_24H_EVALUATION.md"), md);
console.log("wrote PAPER_24H_EVALUATION.md");
