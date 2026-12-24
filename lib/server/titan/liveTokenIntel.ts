/**
 * Verified live token snapshot for Hera (DexScreener).
 * Each field is tagged LIVE or UNAVAILABLE — never invent missing numbers.
 */
import { fetchDexJson, fetchPairsForMints, pairsFromDexPayload } from "../market/dexscreener.js";
import { geckoBaseAndHeaders } from "../markets/pulseBoard.js";
import { CANONICAL_OTHER } from "../../../src/lib/token/canonicalTokens.data.js";
import { canonicalToken, normalizeTicker, type CanonicalToken } from "../../../src/lib/token/canonicalTokens.js";

export const SYN_MINT_DEFAULT = "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump";

export type HeraLiveMeta = {
  ok: boolean;
  source: "DexScreener" | "GeckoTerminal" | "CoinGecko";
  capturedAt: number;
  asOfIso: string;
  asOfLocal: string;
  symbol?: string;
  name?: string;
  mint?: string;
  chain?: string;
  /** Contract on `chain` for assets that are not Solana tokens. */
  address?: string;
  /** True when the ticker or mint matched the verified registry or the caller gave the mint. */
  identityVerified?: boolean;
  /** Other mints using the same ticker. Present only when the ticker is not in the registry. */
  otherMints?: string[];
  pairUrl?: string;
  live: string[];
  unavailable: string[];
};

type DexPair = {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  priceUsd?: string | number;
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  volume?: { h24?: number; h6?: number; h1?: number; m5?: number };
  priceChange?: { h24?: number; h6?: number; h1?: number; m5?: number };
  liquidity?: { usd?: number };
  txns?: { h24?: { buys?: number; sells?: number } };
  baseToken?: { address?: string; name?: string; symbol?: string };
};

function synMint(): string {
  return (
    process.env.SYN_MINT?.trim() ||
    process.env.VITE_SYN_MINT?.trim() ||
    SYN_MINT_DEFAULT
  );
}

export function extractSolanaMint(text: string): string | null {
  const m = text.match(/\b([1-9A-HJ-NP-Za-km-z]{32,44})\b/);
  return m?.[1] ?? null;
}

export function mentionsSyn(text: string): boolean {
  // Product name "SyNexus" is not a token lookup. Only the SYN asset itself is.
  const withoutProduct = text.replace(/\bsynexus\b/gi, " ");
  return /\b(syn[- ]coin|syn[- ]token|syn)\b/i.test(withoutProduct);
}

export function isTokenMetricFollowUp(text: string): boolean {
  return /\b(liquidity|volume|holders?|holder count|market ?cap|mcap|fdv|the price|price now|risk band|the (token|coin|pair)|what about (it|that)|and (its |the )?(liq|liquidity|volume|holders?))\b/i.test(
    text,
  );
}

export function needsLiveTokenFetch(
  message: string,
  opts: { intentHint?: string | null; focusMint?: string | null } = {},
): boolean {
  if (opts.intentHint === "token_lookup" || opts.intentHint === "trade_decision") return true;
  if (mentionsSyn(message)) return true;
  if (extractSolanaMint(message)) return true;
  if (/\$[A-Za-z]{2,12}\b/.test(message)) return true;
  if (/\bwhat'?s going on with\b/i.test(message)) return true;
  if (/\b(price|liquidity|volume|mcap|holders?|market cap|risk|safe|scam|rug|chart|entry) (of|for|on)\b/i.test(message)) return true;
  if (isTokenMetricFollowUp(message)) return true;
  if (opts.focusMint && /\b(it|its|this|that|same|still|buy|sell|hold|exit|safe|risk|why)\b/i.test(message)) {
    return true;
  }
  return false;
}

function formatAsOfClock(date: Date, timeZone?: string | null): string {
  const opts: Intl.DateTimeFormatOptions = {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
    ...(timeZone ? { timeZone } : { timeZone: "UTC" }),
  };
  try {
    return date.toLocaleTimeString("en-US", opts);
  } catch {
    return date.toLocaleTimeString("en-US", {
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
      timeZone: "UTC",
      timeZoneName: "short",
    });
  }
}

function num(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) ? n : null;
}

function usd(n: number): string {
  if (n >= 1_000_000_000) return `$${(n / 1_000_000_000).toFixed(2)}B`;
  if (n >= 1_000_000) return `$${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `$${(n / 1_000).toFixed(1)}K`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  if (n >= 0.0001) return `$${n.toFixed(6)}`;
  return `$${n.toPrecision(4)}`;
}

function pct(n: number): string {
  const sign = n >= 0 ? "+" : "";
  return `${sign}${n.toFixed(2)}%`;
}

function line(label: string, value: number | null, format: (n: number) => string): { text: string; live: boolean } {
  if (value == null) return { text: `${label}: UNAVAILABLE`, live: false };
  return { text: `${label}: LIVE ${format(value)}`, live: true };
}

async function fetchJson(url: string): Promise<unknown> {
  const res = await fetch(url, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`dex_fetch_${res.status}`);
  return res.json();
}

function pickPair(pairs: DexPair[], mint?: string | null, symbol?: string | null): DexPair | null {
  const sol = pairs.filter((p) => (p.chainId || "").toLowerCase() === "solana");
  const pool = sol.length ? sol : pairs;
  const scored = pool
    .filter((p) => {
      if (mint && p.baseToken?.address === mint) return true;
      if (symbol && p.baseToken?.symbol?.toUpperCase() === symbol.toUpperCase()) return true;
      if (!mint && !symbol) return true;
      return false;
    })
    .sort((a, b) => (num(b.liquidity?.usd) ?? 0) - (num(a.liquidity?.usd) ?? 0));
  // No match means no answer. Never substitute an unrelated token for the one asked about.
  return scored[0] ?? null;
}

type GeckoQuote = { usd?: number; usd_market_cap?: number; usd_24h_vol?: number; usd_24h_change?: number };
let otherQuotes: { at: number; rows: Record<string, GeckoQuote> } | null = null;

/** One batched read covers every non-Solana asset in the registry. */
async function loadOtherQuotes(): Promise<Record<string, GeckoQuote>> {
  if (otherQuotes && Date.now() - otherQuotes.at < 30_000) return otherQuotes.rows;
  const { base, headers } = geckoBaseAndHeaders(process.env.COINGECKO_API_KEY);
  const ids = Object.values(CANONICAL_OTHER).map((asset) => asset.id).join(",");
  const res = await fetch(
    `${base}/simple/price?ids=${encodeURIComponent(ids)}&vs_currencies=usd&include_market_cap=true&include_24hr_vol=true&include_24hr_change=true`,
    { headers: { accept: "application/json", ...headers }, signal: AbortSignal.timeout(10_000) },
  );
  if (!res.ok) throw new Error(`coingecko_${res.status}`);
  const rows = (await res.json()) as Record<string, GeckoQuote>;
  otherQuotes = { at: Date.now(), rows };
  return rows;
}

/** BTC, ETH and other non-Solana assets. A Solana token reusing the ticker is not the same asset. */
async function fetchOtherAssetSnapshot(
  asset: Extract<CanonicalToken, { kind: "other" }>,
  asOfLocal: string,
  asOfIso: string,
  captured: Date,
): Promise<{ brief: string; meta: HeraLiveMeta } | null> {
  const quote = (await loadOtherQuotes().catch(() => null))?.[asset.coingeckoId];
  const price = num(quote?.usd);
  if (price == null) return null;
  const rows = [
    line("Price USD", price, usd),
    line("Change 24h", num(quote?.usd_24h_change), pct),
    line("Volume 24h USD", num(quote?.usd_24h_vol), usd),
    line("Market cap USD", num(quote?.usd_market_cap), usd),
  ];
  const label = (row: { text: string }) => row.text.split(":")[0]!.trim();
  return {
    brief: [
      `LIVE TOKEN INTELLIGENCE captured at ${asOfLocal} (${asOfIso}).`,
      `Source: CoinGecko · chain ${asset.chain}.`,
      `Focus token: $${asset.symbol} ${asset.name}${asset.address ? ` · contract ${asset.address}` : " · native asset, no contract"}.`,
      "This is not a Solana token. A Solana token using the same ticker is a different asset.",
      "Use ONLY LIVE fields as numbers. If a field is UNAVAILABLE, say it is unavailable — do not guess.",
      ...rows.map((row) => row.text),
      "Liquidity / holders / top-wallet %: UNAVAILABLE.",
      `End financial answers with: ✓ Data as of ${asOfLocal} · CoinGecko`,
    ].join("\n"),
    meta: {
      ok: true,
      source: "CoinGecko",
      capturedAt: captured.getTime(),
      asOfIso,
      asOfLocal,
      symbol: asset.symbol,
      name: asset.name,
      chain: asset.chain,
      address: asset.address ?? undefined,
      identityVerified: true,
      pairUrl: `https://www.coingecko.com/en/coins/${asset.coingeckoId}`,
      live: rows.filter((row) => row.live).map(label),
      unavailable: [...rows.filter((row) => !row.live).map(label), "Liquidity USD", "Holders", "Top-holder %"],
    },
  };
}

type GeckoPool = {
  attributes?: {
    address?: string;
    name?: string;
    token_price_usd?: string;
    fdv_usd?: string;
    reserve_in_usd?: string;
    volume_usd?: { h24?: string };
    price_change_percentage?: { m5?: string; h1?: string; h24?: string };
    transactions?: { h24?: { buys?: number; sells?: number } };
  };
  relationships?: {
    base_token?: { data?: { id?: string } };
    dex?: { data?: { id?: string } };
  };
};

async function fetchGeckoTokenSnapshot(
  mint: string,
  asOfLocal: string,
  asOfIso: string,
  captured: Date,
): Promise<{ brief: string; meta: HeraLiveMeta } | null> {
  try {
    const json = (await fetchJson(
      `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools`,
    )) as { data?: GeckoPool[] };
    const pool = Array.isArray(json.data) ? json.data[0] : null;
    const a = pool?.attributes;
    if (!a?.address) return null;

    const price = num(a.token_price_usd);
    const liq = num(a.reserve_in_usd);
    const vol = num(a.volume_usd?.h24);
    const fdv = num(a.fdv_usd);
    const ch24 = num(a.price_change_percentage?.h24);
    const ch1 = num(a.price_change_percentage?.h1);
    const ch5 = num(a.price_change_percentage?.m5);
    const buys = num(a.transactions?.h24?.buys);
    const sells = num(a.transactions?.h24?.sells);
    const rows = [
      line("Price USD", price, usd),
      line("Change 5m", ch5, pct),
      line("Change 1h", ch1, pct),
      line("Change 24h", ch24, pct),
      line("Liquidity USD", liq, usd),
      line("Volume 24h USD", vol, usd),
      line("Market cap USD", null, usd),
      line("FDV USD", fdv, usd),
    ];
    const liveLabels = rows.filter((r) => r.live).map((r) => r.text.split(":")[0]!.trim());
    const unavailableLabels = [
      ...rows.filter((r) => !r.live).map((r) => r.text.split(":")[0]!.trim()),
      "Holders",
      "Top-holder %",
      "Unique wallets",
    ];
    const ticker = (a.name || "SYN").split(" / ")[0] || "SYN";
    const pairUrl = `https://www.geckoterminal.com/solana/pools/${a.address}`;
    const dex = pool?.relationships?.dex?.data?.id || "unknown";
    const brief = [
      `LIVE TOKEN INTELLIGENCE captured at ${asOfLocal} (${asOfIso}).`,
      `Source: GeckoTerminal · ${dex} (DexScreener has not indexed this pair yet).`,
      `Focus token: $${ticker} · mint ${mint}.`,
      "Follow-ups about price, liquidity, volume, holders, or risk refer to THIS token unless a new token is named.",
      "Use ONLY LIVE fields as numbers. If a field is UNAVAILABLE, say it is unavailable — do not guess.",
      ...rows.map((r) => r.text),
      buys != null || sells != null
        ? `24h txns: LIVE buys ${buys ?? "UNAVAILABLE"} / sells ${sells ?? "UNAVAILABLE"}`
        : "24h txns: UNAVAILABLE",
      "Holders / top-wallet % / unique wallets: UNAVAILABLE.",
      `Pair URL: ${pairUrl}`,
      `End financial answers with: ✓ Data as of ${asOfLocal} · GeckoTerminal`,
    ].join("\n");
    return {
      brief,
      meta: {
        ok: true,
        source: "GeckoTerminal",
        capturedAt: captured.getTime(),
        asOfIso,
        asOfLocal,
        symbol: ticker,
        name: ticker,
        mint,
        chain: "solana",
        identityVerified: true,
        pairUrl,
        live: liveLabels,
        unavailable: unavailableLabels,
      },
    };
  } catch {
    return null;
  }
}

function isSynSymbol(symbol?: string | null): boolean {
  return (symbol || "").trim().toUpperCase() === "SYN";
}

/** Everyday words that are also listed tickers. In lower case they are almost never the token. */
const WORD_TICKERS = new Set(["ME", "US", "IT", "OPEN", "CASH", "AUTO", "SOON", "CARDS", "PRIME", "USELESS", "STABLE", "ARC", "OP"]);

/** A listed ticker named without a dollar sign, such as "price of BONK". */
export function namedCanonicalTicker(text: string): string | null {
  const asked = text.match(
    /\b(?:price|liquidity|volume|mcap|market cap|holders?|risk|chart) (?:of|for|on) (?:the )?([A-Za-z0-9]{2,12})\b/i,
  )?.[1];
  if (asked && canonicalToken(asked) && (asked === asked.toUpperCase() || !WORD_TICKERS.has(asked.toUpperCase()))) {
    return asked.toUpperCase();
  }
  // In an all-caps message, capitals say nothing about which word is a ticker.
  if (!/[a-z]/.test(text)) return null;
  const capitals = text.match(/\b[A-Z][A-Z0-9]{2,11}\b/g) ?? [];
  return capitals.find((word) => canonicalToken(word)) ?? null;
}

export async function resolveLiveTokenQuery(
  message: string,
  focusMint?: string | null,
  focusSymbol?: string | null,
): Promise<{ mint?: string; symbol?: string }> {
  const mintFromText = extractSolanaMint(message);
  if (mintFromText) return { mint: mintFromText };
  if (mentionsSyn(message) || isSynSymbol(focusSymbol)) return { mint: synMint(), symbol: "SYN" };
  const dollar = message.match(/\$([A-Za-z]{2,12})\b/);
  if (dollar?.[1]) {
    const symbol = dollar[1].toUpperCase();
    if (symbol === "SYN") return { mint: synMint(), symbol: "SYN" };
    return { symbol };
  }
  const named = namedCanonicalTicker(message);
  if (named) return { symbol: named };
  if (focusMint) return { mint: focusMint, symbol: focusSymbol ?? undefined };
  if (isSynSymbol(focusSymbol)) return { mint: synMint(), symbol: "SYN" };
  if (focusSymbol) return { symbol: focusSymbol };
  return {};
}

export async function fetchVerifiedTokenSnapshot(opts: {
  mint?: string | null;
  symbol?: string | null;
  timeZone?: string | null;
}): Promise<{ brief: string; meta: HeraLiveMeta }> {
  const captured = new Date();
  const asOfIso = captured.toISOString();
  const asOfLocal = formatAsOfClock(captured, opts.timeZone);
  const unavailableMeta = (reason: string): { brief: string; meta: HeraLiveMeta } => ({
    brief: [
      `LIVE TOKEN INTELLIGENCE unavailable at ${asOfLocal} (${asOfIso}, DexScreener).`,
      reason,
      "Say live data could not be retrieved. Do not invent price, liquidity, volume, market cap, or holders.",
    ].join("\n"),
    meta: {
      ok: false,
      source: "DexScreener",
      capturedAt: captured.getTime(),
      asOfIso,
      asOfLocal,
      mint: opts.mint ?? undefined,
      symbol: opts.symbol ?? undefined,
      live: [],
      unavailable: ["price", "liquidity", "volume", "marketCap", "holders", "risk"],
    },
  });

  try {
    const canonical = opts.mint || isSynSymbol(opts.symbol) ? null : canonicalToken(opts.symbol);
    if (canonical?.kind === "other") {
      const snapshot = await fetchOtherAssetSnapshot(canonical, asOfLocal, asOfIso, captured);
      return snapshot ?? unavailableMeta(`No live CoinGecko quote for ${canonical.name} ($${canonical.symbol}).`);
    }
    const mint = opts.mint || (isSynSymbol(opts.symbol) ? synMint() : canonical?.mint ?? null);
    const symbol = isSynSymbol(opts.symbol) ? "SYN" : normalizeTicker(opts.symbol) || null;
    let pairs: DexPair[] = [];
    if (mint) {
      pairs = await fetchPairsForMints([mint]);
    }
    // Never fuzzy-search "SYN" — DexScreener collides with Synapse and others.
    if (!mint && symbol) {
      const json = await fetchDexJson(`/latest/dex/search?q=${encodeURIComponent(symbol)}`);
      pairs = pairsFromDexPayload(json);
    }
    const pair = pickPair(pairs, mint, mint ? null : symbol);
    const otherMints = mint
      ? []
      : [
          ...new Set(
            pairs
              .filter((p) => p.chainId === pair?.chainId && p.baseToken?.symbol?.toUpperCase() === symbol)
              .map((p) => p.baseToken?.address)
              .filter((address): address is string => Boolean(address) && address !== pair?.baseToken?.address),
          ),
        ];
    if (!pair?.baseToken?.symbol) {
      if (mint) {
        const gecko = await fetchGeckoTokenSnapshot(mint, asOfLocal, asOfIso, captured);
        if (gecko) return gecko;
      }
      const which = mint ? `mint ${mint}` : symbol ? `$${symbol}` : "this query";
      return unavailableMeta(`No matching DexScreener pair for ${which}.`);
    }
    if (mint && pair.baseToken.address && pair.baseToken.address !== mint) {
      return unavailableMeta(`DexScreener pair mint mismatch for ${mint}.`);
    }

    const price = num(pair.priceUsd);
    const liq = num(pair.liquidity?.usd);
    const vol = num(pair.volume?.h24);
    const mcap = num(pair.marketCap);
    const fdv = num(pair.fdv);
    const ch24 = num(pair.priceChange?.h24);
    const ch1 = num(pair.priceChange?.h1);
    const ch5 = num(pair.priceChange?.m5);
    const buys = num(pair.txns?.h24?.buys);
    const sells = num(pair.txns?.h24?.sells);

    const rows = [
      line("Price USD", price, usd),
      line("Change 5m", ch5, pct),
      line("Change 1h", ch1, pct),
      line("Change 24h", ch24, pct),
      line("Liquidity USD", liq, usd),
      line("Volume 24h USD", vol, usd),
      line("Market cap USD", mcap, usd),
      line("FDV USD", fdv, usd),
    ];
    const liveLabels = rows.filter((r) => r.live).map((r) => r.text.split(":")[0]!.trim());
    const unavailableLabels = [
      ...rows.filter((r) => !r.live).map((r) => r.text.split(":")[0]!.trim()),
      "Holders",
      "Top-holder %",
      "Unique wallets",
    ];

    const inferred: string[] = [];
    if (liq != null && liq < 15_000) inferred.push("Thin liquidity (inferred from LIVE liquidity, not a DexScreener risk score).");
    if (liq != null && vol != null && liq > 0 && vol / liq >= 3) {
      inferred.push("Volume is high vs liquidity (inferred pressure proxy — not a holder count).");
    }

    const ticker = pair.baseToken.symbol;
    const name = pair.baseToken.name || ticker;
    const pairMint = pair.baseToken.address || mint || "";
    const brief = [
      `LIVE TOKEN INTELLIGENCE captured at ${asOfLocal} (${asOfIso}).`,
      `Source: DexScreener · pair ${pair.dexId ?? "unknown"} · ${pair.chainId ?? "solana"}.`,
      `Focus token: $${ticker} ${name}${pairMint ? ` · mint ${pairMint}` : ""}.`,
      mint
        ? ""
        : `IDENTITY NOT VERIFIED: $${ticker} is not in the verified registry.${otherMints.length ? ` ${otherMints.length} other mint(s) use the same ticker.` : ""} Say so, read out the mint, and ask the user to confirm it.`,
      "Follow-ups about price, liquidity, volume, holders, or risk refer to THIS token unless a new token is named.",
      "Use ONLY LIVE fields as numbers. If a field is UNAVAILABLE, say it is unavailable — do not guess.",
      ...rows.map((r) => r.text),
      buys != null || sells != null
        ? `24h txns: LIVE buys ${buys ?? "UNAVAILABLE"} / sells ${sells ?? "UNAVAILABLE"}`
        : "24h txns: UNAVAILABLE",
      "Holders / top-wallet % / unique wallets: UNAVAILABLE (DexScreener does not publish holder concentration).",
      inferred.length ? `Inferred (label as inferred, not as DexScreener facts): ${inferred.join(" ")}` : "",
      pair.url ? `Pair URL: ${pair.url}` : "",
      `End financial answers with: ✓ Data as of ${asOfLocal} · DexScreener`,
    ]
      .filter(Boolean)
      .join("\n");

    return {
      brief,
      meta: {
        ok: true,
        source: "DexScreener",
        capturedAt: captured.getTime(),
        asOfIso,
        asOfLocal,
        symbol: ticker,
        name,
        mint: pairMint,
        chain: pair.chainId ?? "solana",
        identityVerified: Boolean(mint),
        ...(otherMints.length ? { otherMints: otherMints.slice(0, 5) } : {}),
        pairUrl: pair.url,
        live: liveLabels,
        unavailable: unavailableLabels,
      },
    };
  } catch {
    return unavailableMeta("DexScreener request failed.");
  }
}
