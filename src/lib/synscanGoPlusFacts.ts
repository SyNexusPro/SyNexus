/** GoPlus documents holder percent as a fraction: 1 means 100%. */
export type SynScanProviderFacts = {
  provider: "goplus" | "rugcheck";
  freshness: "LIVE" | "UNAVAILABLE";
  holderCount: number | null;
  topWalletPct: number | null;
  top5WalletsPct: number | null;
  top10WalletsPct: number | null;
  mintAuthorityActive: boolean | null;
  freezeAuthorityActive: boolean | null;
  riskyMintOrFreezeAuthorityActive: boolean | null;
  guarantee: false;
};

function num(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

/** Convert a measured share to a 0–100 percentage. Missing stays null. */
export function shareToPct(value: unknown, unit: "fraction" | "percent"): number | null {
  const n = num(value);
  if (n == null || n < 0) return null;
  const pct = unit === "fraction" ? (n <= 1 ? n * 100 : n) : n > 1 || n === 0 ? n : n * 100;
  return Math.round(pct * 10_000) / 10_000;
}

function statusFlag(value: unknown): boolean | null {
  if (value == null) return null;
  if (typeof value === "object" && value && "status" in value) {
    return statusFlag((value as { status?: unknown }).status);
  }
  if (value === 1 || value === "1" || value === true) return true;
  if (value === 0 || value === "0" || value === false) return false;
  return null;
}

function sumTop(holders: Array<{ percent?: unknown; pct?: unknown }>, count: number, unit: "fraction" | "percent"): number | null {
  const shares = holders
    .slice(0, count)
    .map((row) => shareToPct(unit === "fraction" ? row.percent : row.pct ?? row.percent, unit))
    .filter((value): value is number => value != null);
  if (!shares.length) return null;
  return Math.round(shares.reduce((sum, value) => sum + value, 0) * 10_000) / 10_000;
}

function emptyFacts(provider: SynScanProviderFacts["provider"]): SynScanProviderFacts {
  return {
    provider,
    freshness: "UNAVAILABLE",
    holderCount: null,
    topWalletPct: null,
    top5WalletsPct: null,
    top10WalletsPct: null,
    mintAuthorityActive: null,
    freezeAuthorityActive: null,
    riskyMintOrFreezeAuthorityActive: null,
    guarantee: false,
  };
}

export function factsFromGoPlus(mint: string, payload: unknown): SynScanProviderFacts {
  const body = payload && typeof payload === "object" ? (payload as { code?: unknown; result?: unknown }) : null;
  if (!body || (body.code !== 1 && body.code !== "1") || !body.result || typeof body.result !== "object") {
    return emptyFacts("goplus");
  }
  const result = body.result as Record<string, unknown>;
  const row = result[mint] ?? result[mint.toLowerCase()];
  if (!row || typeof row !== "object") return emptyFacts("goplus");
  const token = row as Record<string, unknown>;
  const holders = Array.isArray(token.holders) ? (token.holders as Array<{ percent?: unknown }>) : [];
  const mintAuthorityActive = statusFlag(token.mintable);
  const freezeAuthorityActive = statusFlag(token.freezable);
  const risky =
    mintAuthorityActive == null && freezeAuthorityActive == null
      ? null
      : mintAuthorityActive === true || freezeAuthorityActive === true;
  return {
    provider: "goplus",
    freshness: "LIVE",
    holderCount: num(token.holder_count),
    topWalletPct: holders[0] ? shareToPct(holders[0].percent, "fraction") : null,
    top5WalletsPct: sumTop(holders, 5, "fraction"),
    top10WalletsPct: sumTop(holders, 10, "fraction"),
    mintAuthorityActive,
    freezeAuthorityActive,
    riskyMintOrFreezeAuthorityActive: risky,
    guarantee: false,
  };
}

export function factsFromRugcheck(payload: unknown): SynScanProviderFacts {
  if (!payload || typeof payload !== "object") return emptyFacts("rugcheck");
  const body = payload as {
    topHolders?: Array<{ pct?: unknown; percent?: unknown }>;
    totalHolders?: unknown;
    mintAuthority?: unknown;
    freezeAuthority?: unknown;
  };
  const holders = Array.isArray(body.topHolders) ? body.topHolders : [];
  const mintAuthorityActive = body.mintAuthority === undefined ? null : body.mintAuthority != null;
  const freezeAuthorityActive = body.freezeAuthority === undefined ? null : body.freezeAuthority != null;
  const risky =
    mintAuthorityActive == null && freezeAuthorityActive == null
      ? null
      : mintAuthorityActive === true || freezeAuthorityActive === true;
  const measured = holders.length > 0 || mintAuthorityActive != null || freezeAuthorityActive != null;
  return {
    provider: "rugcheck",
    freshness: measured ? "LIVE" : "UNAVAILABLE",
    holderCount: num(body.totalHolders),
    topWalletPct: holders[0] ? shareToPct(holders[0].pct ?? holders[0].percent, "percent") : null,
    top5WalletsPct: sumTop(holders, 5, "percent"),
    top10WalletsPct: sumTop(holders, 10, "percent"),
    mintAuthorityActive,
    freezeAuthorityActive,
    riskyMintOrFreezeAuthorityActive: risky,
    guarantee: false,
  };
}

export function holderReadingsDisagree(left: number | null, right: number | null, tolerancePct = 5): boolean {
  if (left == null || right == null) return false;
  return Math.abs(left - right) > tolerancePct;
}
