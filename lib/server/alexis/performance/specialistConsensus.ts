/**
 * Specialist consensus for paper strategy decisions.
 * Each agent votes from an independent evidence axis.
 * Shared upstream data cannot create false consensus.
 * Risk and security agents may veto.
 */
export type SpecialistRole =
  | "technical"
  | "sentiment"
  | "whale"
  | "security"
  | "liquidity"
  | "risk"
  | "validation";

export type SpecialistVote = {
  role: SpecialistRole;
  upstream: string;
  score: number;
  approve: boolean;
  veto: boolean;
  reason: string;
  historicalAccuracy: number;
};

export type ConsensusResult = {
  approved: boolean;
  weightedScore: number;
  approvals: number;
  vetoed: boolean;
  vetoReasons: string[];
  insufficientEvidence: boolean;
  independentUpstreams: number;
  votes: SpecialistVote[];
};

const MIN_INDEPENDENT = 3;
const MIN_WEIGHTED = 0.55;

export function specialistVotes(input: {
  price: number;
  fast: number | null;
  trend: number | null;
  momentum5: number | null;
  atrPct: number | null;
  volumeRatio: number | null;
  liquidityUsd: number | null;
  whaleConcentrationPct: number | null;
  securityOk: boolean | null;
  regime: "bullish" | "bearish" | "sideways" | "volatile";
  accuracy?: Partial<Record<SpecialistRole, number>>;
}): SpecialistVote[] {
  const acc = {
    technical: input.accuracy?.technical ?? 0.55,
    sentiment: input.accuracy?.sentiment ?? 0.5,
    whale: input.accuracy?.whale ?? 0.5,
    security: input.accuracy?.security ?? 0.9,
    liquidity: input.accuracy?.liquidity ?? 0.7,
    risk: input.accuracy?.risk ?? 0.75,
    validation: input.accuracy?.validation ?? 0.6,
  };
  const votes: SpecialistVote[] = [];

  const technicalOk =
    input.fast != null &&
    input.trend != null &&
    input.price > input.fast &&
    input.price > input.trend &&
    input.fast >= input.trend &&
    (input.momentum5 ?? 0) >= 0.01;
  votes.push({
    role: "technical",
    upstream: "price-structure",
    score: technicalOk ? 0.8 : 0.2,
    approve: technicalOk,
    veto: false,
    reason: technicalOk ? "Trend and momentum confirmed from price structure." : "Technical structure is incomplete or weak.",
    historicalAccuracy: acc.technical,
  });

  const sentimentOk = input.regime === "bullish" || (input.regime === "sideways" && (input.momentum5 ?? 0) > 0.02);
  votes.push({
    role: "sentiment",
    upstream: "regime-label",
    score: sentimentOk ? 0.7 : input.regime === "bearish" ? 0.15 : 0.4,
    approve: sentimentOk,
    veto: input.regime === "bearish",
    reason: `Regime ${input.regime}.`,
    historicalAccuracy: acc.sentiment,
  });

  const whaleOk = input.whaleConcentrationPct == null || input.whaleConcentrationPct < 35;
  votes.push({
    role: "whale",
    upstream: "holder-concentration",
    score: whaleOk ? 0.65 : 0.2,
    approve: whaleOk,
    veto: input.whaleConcentrationPct != null && input.whaleConcentrationPct >= 50,
    reason:
      input.whaleConcentrationPct == null
        ? "Whale concentration UNKNOWN — not treated as confirmation."
        : `Top concentration ${input.whaleConcentrationPct.toFixed(2)}%.`,
    historicalAccuracy: acc.whale,
  });

  const securityOk = input.securityOk !== false;
  votes.push({
    role: "security",
    upstream: "security-screen",
    score: input.securityOk === true ? 0.85 : input.securityOk == null ? 0.4 : 0.05,
    approve: securityOk,
    veto: input.securityOk === false,
    reason:
      input.securityOk === true
        ? "Security screen clear. Not a safety guarantee."
        : input.securityOk == null
          ? "Security evidence UNKNOWN."
          : "Security screen failed.",
    historicalAccuracy: acc.security,
  });

  const liquidityOk = input.liquidityUsd == null || input.liquidityUsd >= 25_000;
  votes.push({
    role: "liquidity",
    upstream: "liquidity-measure",
    score: liquidityOk ? 0.7 : 0.15,
    approve: liquidityOk,
    veto: input.liquidityUsd != null && input.liquidityUsd < 10_000,
    reason:
      input.liquidityUsd == null
        ? "Liquidity UNKNOWN for this historical bar."
        : `Liquidity $${input.liquidityUsd.toFixed(0)}.`,
    historicalAccuracy: acc.liquidity,
  });

  const atrOk = input.atrPct == null || (input.atrPct >= 0.005 && input.atrPct <= 0.08);
  const riskVeto = input.regime === "volatile" && (input.atrPct ?? 0) > 0.06;
  votes.push({
    role: "risk",
    upstream: "volatility-risk",
    score: atrOk && !riskVeto ? 0.75 : 0.2,
    approve: atrOk && !riskVeto,
    veto: riskVeto || (input.atrPct != null && input.atrPct > 0.1),
    reason: riskVeto ? "Risk veto: volatile regime with elevated ATR." : `ATR% ${input.atrPct ?? "UNKNOWN"}.`,
    historicalAccuracy: acc.risk,
  });

  const volumeOk = input.volumeRatio == null || input.volumeRatio >= 0.9;
  votes.push({
    role: "validation",
    upstream: "volume-confirm",
    score: volumeOk ? 0.65 : 0.25,
    approve: volumeOk && technicalOk,
    veto: false,
    reason:
      input.volumeRatio == null
        ? "Volume UNKNOWN — validation does not invent confirmation."
        : `Volume ratio ${input.volumeRatio.toFixed(2)}.`,
    historicalAccuracy: acc.validation,
  });

  return votes;
}

export function resolveConsensus(votes: SpecialistVote[]): ConsensusResult {
  const vetoes = votes.filter((vote) => vote.veto);
  const upstreams = new Set(votes.filter((vote) => vote.approve).map((vote) => vote.upstream));
  let weight = 0;
  let score = 0;
  for (const vote of votes) {
    const w = Math.max(0.05, Math.min(1, vote.historicalAccuracy));
    weight += w;
    score += w * vote.score;
  }
  const weightedScore = weight > 0 ? score / weight : 0;
  const approvals = votes.filter((vote) => vote.approve).length;
  const independentUpstreams = upstreams.size;
  const insufficientEvidence = independentUpstreams < MIN_INDEPENDENT || votes.some((vote) => vote.score <= 0.2 && vote.role === "security");
  const approved =
    vetoes.length === 0 &&
    !insufficientEvidence &&
    weightedScore >= MIN_WEIGHTED &&
    approvals >= 4 &&
    independentUpstreams >= MIN_INDEPENDENT;

  return {
    approved,
    weightedScore: Number(weightedScore.toFixed(4)),
    approvals,
    vetoed: vetoes.length > 0,
    vetoReasons: vetoes.map((vote) => `${vote.role}: ${vote.reason}`),
    insufficientEvidence,
    independentUpstreams,
    votes,
  };
}
