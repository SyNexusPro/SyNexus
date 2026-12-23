import { ASSETS, FEATURE_PARAMS, loadAsset } from "./labLib.js";
// Classification quality, measured on real candles. Calibrate on dev, confirm on val. Never holdout.
type Variant = { name: string; params: Record<string, unknown> };
const variants: Variant[] = [
  { name: "legacy", params: {} },
  { name: "v2 k=0.4 rank=.85", params: { regimeMode: "v2", regimeTrendK: 0.4, regimeVolRank: 0.85 } },
  { name: "v2 k=0.6 rank=.85", params: { regimeMode: "v2", regimeTrendK: 0.6, regimeVolRank: 0.85 } },
  { name: "v2 k=0.8 rank=.85", params: { regimeMode: "v2", regimeTrendK: 0.8, regimeVolRank: 0.85 } },
  { name: "v2 k=0.6 rank=.90", params: { regimeMode: "v2", regimeTrendK: 0.6, regimeVolRank: 0.9 } },
];
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / Math.max(1, x.length);
for (const v of variants) {
  const out: Record<string, Record<string, { n: number; trail48: number[]; trailVol: number[]; fwdVol: number[]; runs: number[] }>> = { dev: {}, val: {} };
  for (const sym of ASSETS) {
    const d = loadAsset(sym, { ...FEATURE_PARAMS, ...v.params } as never);
    if (!d) continue;
    for (const si of [0, 1]) {
      const seg = d.segs[si]!;
      const bucket = out[seg.name]!;
      let prev = "";
      let run = 0;
      for (let i = seg.from; i < seg.to - 25; i += 1) {
        const ft = d.features[i];
        if (!ft) continue;
        const r = ft.regime;
        const a = (bucket[r] ??= { n: 0, trail48: [], trailVol: [], fwdVol: [], runs: [] });
        a.n += 1;
        a.trail48.push(((d.candles[i - 1]!.c / d.candles[i - 49]!.c) - 1) * 100);
        let s1 = 0;
        for (let k = 1; k <= 24; k += 1) { const rr = Math.log(d.candles[i - k]!.c / d.candles[i - k - 1]!.c); s1 += rr * rr; }
        a.trailVol.push(Math.sqrt(s1 / 24) * 100);
        let s2 = 0;
        for (let k = 1; k <= 24; k += 1) { const rr = Math.log(d.candles[i + k]!.c / d.candles[i + k - 1]!.c); s2 += rr * rr; }
        a.fwdVol.push(Math.sqrt(s2 / 24) * 100);
        if (r === prev) run += 1; else { if (prev) (bucket[prev]!.runs).push(run); run = 1; prev = r; }
      }
    }
  }
  console.log(`\n== ${v.name}`);
  for (const segName of ["dev", "val"]) {
    const b = out[segName]!;
    const tot = Object.values(b).reduce((s, a) => s + a.n, 0);
    for (const r of ["bull", "bear", "sideways", "volatile"]) {
      const a = b[r];
      if (!a) { console.log(`  ${segName} ${r.padEnd(9)} none`); continue; }
      console.log(`  ${segName} ${r.padEnd(9)} share ${(a.n / tot * 100).toFixed(1).padStart(5)}%  trailing48h ret ${mean(a.trail48).toFixed(2).padStart(6)}%  trailing vol ${mean(a.trailVol).toFixed(3)}%  fwd24 vol ${mean(a.fwdVol).toFixed(3)}%  avg run ${mean(a.runs).toFixed(1)}h`);
    }
  }
}
