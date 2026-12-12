/**
 * Lightweight intelligence evaluation + response-time monitoring for research specialists.
 * Does not call paid models in unit tests — records local SLO samples only.
 */
export type ResearchEvalSample = {
  at: string;
  latencyMs: number;
  marketFreshness: string;
  securityFreshness: string;
  historyFreshness: string;
  grounded: boolean;
};

const samples: ResearchEvalSample[] = [];
const MAX = 200;

export const RESEARCH_LATENCY_SLO_MS = 8_000;

export function recordResearchEval(sample: Omit<ResearchEvalSample, "at"> & { at?: string }): ResearchEvalSample {
  const row: ResearchEvalSample = {
    at: sample.at ?? new Date().toISOString(),
    latencyMs: sample.latencyMs,
    marketFreshness: sample.marketFreshness,
    securityFreshness: sample.securityFreshness,
    historyFreshness: sample.historyFreshness,
    grounded: sample.grounded,
  };
  samples.push(row);
  if (samples.length > MAX) samples.splice(0, samples.length - MAX);
  return row;
}

export function researchEvalSnapshot() {
  const n = samples.length;
  if (!n) {
    return {
      count: 0,
      p50LatencyMs: null as number | null,
      p95LatencyMs: null as number | null,
      sloMs: RESEARCH_LATENCY_SLO_MS,
      withinSloPct: null as number | null,
      groundedPct: null as number | null,
    };
  }
  const sorted = samples.map((s) => s.latencyMs).sort((a, b) => a - b);
  const p50 = sorted[Math.floor((n - 1) * 0.5)] ?? null;
  const p95 = sorted[Math.floor((n - 1) * 0.95)] ?? null;
  const within = samples.filter((s) => s.latencyMs <= RESEARCH_LATENCY_SLO_MS).length;
  const grounded = samples.filter((s) => s.grounded).length;
  return {
    count: n,
    p50LatencyMs: p50,
    p95LatencyMs: p95,
    sloMs: RESEARCH_LATENCY_SLO_MS,
    withinSloPct: Number(((within / n) * 100).toFixed(1)),
    groundedPct: Number(((grounded / n) * 100).toFixed(1)),
  };
}
