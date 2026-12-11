/**
 * Central read-only intelligence routing for Hera.
 * Selects existing providers from the question, runs independent reads in parallel,
 * and returns evidence. It never trades, signs, or invents a missing reading.
 */
import { defaultRunners } from "./approvedTools.js";
import { searchDexPairs } from "../market/dexscreener.js";
import {
  collectHeraFindings,
  investigateSyNexus,
  needsExternalResearch,
  needsSystemInvestigation,
  researchExternalTopic,
} from "./systemAwareness.js";

type Env = Record<string, string | undefined>;

export type ResearchPlan = {
  market: boolean;
  news: boolean;
  memory: boolean;
  sentinels: boolean;
  gateway: boolean;
  alexus: boolean;
  venues: boolean;
  system: boolean;
  findings: boolean;
  external: boolean;
};

export function planHeraResearch(query: string): ResearchPlan {
  const lower = query.toLowerCase();
  const mint = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(query);
  const market = mint || /\b(price|token|coin|mint|liquidity|holders?|safe|risk|rug|security|scan|market|volume|chart|bonk|solana|bitcoin|btc|eth)\b/.test(lower);
  const news = /\b(news|headlines?|wire|social|trending)\b/.test(lower);
  return {
    market: market && !/\b(bitcoin|btc|ethereum|eth)\b/.test(lower) && !(needsExternalResearch(query) && !mint && !/\b(price|token|mint|liquidity)\b/.test(lower)),
    news,
    memory: market || news || /\b(remember|memory|last time|research|learn)\b/.test(lower) || query.trim().length >= 12,
    sentinels: /\b(sentinel|aegis|leviathan|cipher|helix|pulse health)\b/.test(lower),
    gateway: /\b(gateway|live trading|alexis)\b/.test(lower),
    alexus: /\b(alexus|paper lessons?|paper trading)\b/.test(lower),
    venues: /\b(price|venues?|ticker|market)\b/.test(lower) && !mint,
    system: needsSystemInvestigation(query),
    findings: /\b(what should i know|anything important|needs attention|proactive|missing integration)\b/.test(lower),
    external: needsExternalResearch(query),
  };
}

function candidateSymbol(query: string): string | null {
  const skip = new Set(["what", "whats", "what's", "is", "the", "and", "for", "with", "about", "token", "coin", "price", "safe", "risk", "market", "please", "hera", "tell", "me", "how", "much"]);
  const words = query.match(/\b[A-Za-z][A-Za-z0-9]{1,14}\b/g) ?? [];
  const named = words.find((word) => !skip.has(word.toLowerCase()) && word === word.toUpperCase() && word.length >= 2);
  if (named) return named;
  const fallback = words.find((word) => !skip.has(word.toLowerCase()) && word.length >= 3);
  return fallback ?? null;
}

const WRAPPED_SOL = "So11111111111111111111111111111111111111112";
const KNOWN_SYMBOLS: Record<string, string> = {
  SOL: WRAPPED_SOL,
  WSOL: WRAPPED_SOL,
  SOLANA: WRAPPED_SOL,
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
};

async function resolveAddress(query: string, env: Env): Promise<{ address: string; symbol: string | null; note: string } | null> {
  const mint = query.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  if (mint) return { address: mint, symbol: null, note: "" };
  const symbol = candidateSymbol(query);
  if (!symbol) return null;
  const known = KNOWN_SYMBOLS[symbol.toUpperCase()];
  if (known) return { address: known, symbol: symbol.toUpperCase(), note: "Resolved from the known SyNexus symbol map." };
  const pairs = await searchDexPairs(symbol, fetch, env);
  const exact = pairs.filter(
    (pair) =>
      (pair.chainId || "").toLowerCase() === "solana" &&
      pair.baseToken?.address &&
      (pair.baseToken?.symbol || "").toLowerCase() === symbol.toLowerCase(),
  );
  const grouped = new Map<string, { count: number; liquidity: number; symbol: string }>();
  for (const pair of exact) {
    const address = pair.baseToken?.address;
    if (!address) continue;
    const current = grouped.get(address) ?? { count: 0, liquidity: 0, symbol: pair.baseToken?.symbol || symbol };
    current.count += 1;
    current.liquidity += Number(pair.liquidity?.usd ?? 0);
    grouped.set(address, current);
  }
  const ranked = [...grouped.entries()].sort((a, b) => b[1].count - a[1].count || b[1].liquidity - a[1].liquidity);
  const chosen = ranked[0];
  if (!chosen) return null;
  const lookalike = ranked.slice(1).sort((a, b) => b[1].liquidity - a[1].liquidity)[0];
  const note = lookalike
    ? `Another token also uses the symbol ${symbol}: ${lookalike[0]} across ${lookalike[1].count} pairs. Confirm the mint before treating them as the same asset.`
    : "";
  return { address: chosen[0], symbol: chosen[1].symbol, note };
}

async function coinGeckoPrice(address: string): Promise<string> {
  const response = await fetch(
    `https://api.coingecko.com/api/v3/simple/token_price/solana?contract_addresses=${encodeURIComponent(address)}&vs_currencies=usd`,
    { signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) return `CoinGecko: UNAVAILABLE (HTTP ${response.status}).`;
  const body = (await response.json()) as Record<string, { usd?: number }>;
  const price = body[address]?.usd ?? body[address.toLowerCase()]?.usd;
  if (typeof price !== "number") return "CoinGecko: no USD price for this contract. Do not invent one.";
  return `CoinGecko USD price: ${price}.`;
}

async function newsHeadlines(): Promise<string> {
  const response = await fetch("https://min-api.cryptocompare.com/data/v2/news/?lang=EN&extraParams=synexus-hera", {
    signal: AbortSignal.timeout(8_000),
  });
  if (response.ok) {
    const body = (await response.json()) as { Data?: Array<{ title?: string; source_info?: { name?: string } }> };
    const items = (body.Data ?? []).slice(0, 5).map((item) => `${item.source_info?.name || "news"}: ${item.title || "untitled"}`);
    if (items.length) return `News headlines: ${items.join(" | ")}`;
  }
  const feeds = [
    ["CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
    ["Cointelegraph", "https://cointelegraph.com/rss"],
  ] as const;
  const headlines: string[] = [];
  for (const [source, url] of feeds) {
    try {
      const feed = await fetch(url, { signal: AbortSignal.timeout(8_000), headers: { accept: "application/rss+xml, text/xml" } });
      if (!feed.ok) continue;
      const xml = await feed.text();
      const titles = [...xml.matchAll(/<item[\s\S]*?<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)]
        .map((match) => match[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
        .filter((title): title is string => Boolean(title && title.length >= 12))
        .slice(0, 3);
      for (const title of titles) headlines.push(`${source}: ${title}`);
    } catch {
      /* try the next Wire feed */
    }
    if (headlines.length >= 5) break;
  }
  if (!headlines.length) return `News feed: UNAVAILABLE (HTTP ${response.status}).`;
  return `News headlines from The Wire sources: ${headlines.slice(0, 5).join(" | ")}`;
}

function compact(text: string, limit: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > limit ? `${cleaned.slice(0, limit - 1)}…` : cleaned;
}

export async function researchHeraQuestion(query: string, env: Env): Promise<string> {
  const started = Date.now();
  const plan = planHeraResearch(query);
  const runners = defaultRunners(env);
  const jobs: Array<Promise<string>> = [];
  const evm = query.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0];
  if (evm) jobs.push(runners.alchemyIntel(evm, query).catch(() => "Alchemy: UNAVAILABLE."));
  const major = /\b(bitcoin|btc|ethereum|eth)\b/i.test(query) && !/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(query);

  if (plan.system || /\bwhere is\b.+\bimplemented\b/i.test(query)) {
    jobs.push(investigateSyNexus(query, env).catch(() => "System investigation: UNAVAILABLE."));
  }
  if (plan.findings) jobs.push(collectHeraFindings(env).catch(() => "Proactive findings: UNAVAILABLE."));
  if (plan.external) jobs.push(researchExternalTopic(query).catch(() => "External research: UNAVAILABLE."));
  if (plan.news) jobs.push(newsHeadlines().catch(() => "News feed: UNAVAILABLE."));
  if (plan.sentinels || /\bsentinel status\b/i.test(query)) jobs.push(runners.sentinelStatus());
  if (plan.gateway) jobs.push(runners.gatewayStatus().then((text) => text.replace(/\s+/g, " ").slice(0, 280)));
  if (plan.alexus) jobs.push(runners.alexusLearning());
  if (plan.venues || major) jobs.push(runners.venueDesk());

  if (plan.market && !evm && !major) {
    jobs.push((async () => {
      const resolved = await resolveAddress(query, env);
      if (!resolved) return "Market research: no token was resolved from the question. Do not invent a price or a safety result.";
      const [cross, gecko] = await Promise.all([
        runners.marketCrossVerify({ address: resolved.address, chainId: "solana" }),
        coinGeckoPrice(resolved.address).catch(() => "CoinGecko: UNAVAILABLE."),
      ]);
      return `Resolved ${resolved.symbol || "token"} ${resolved.address}. ${resolved.note} ${cross} ${gecko}`;
    })());
  }
  if (/\b(sync ?scan|synscan|syncscan)\b/i.test(query) && !plan.market && !plan.sentinels) {
    jobs.push(runners.sentinelStatus());
  }
  if (plan.memory && query.trim().length >= 3) {
    jobs.push(
      runners
        .memorySearch(query.slice(0, 240))
        .then((text) => compact(text, 280))
        .catch(() => "Memory: UNAVAILABLE."),
    );
  }
  if (!jobs.length && !evm) jobs.push(runners.memorySearch(query.slice(0, 240)).catch(() => "Memory: UNAVAILABLE."));

  const parts = await Promise.all(jobs);
  return compact(
    [
      `Hera research finished in ${Date.now() - started}ms.`,
      "LIVE readings are measurements. Anything else is context, not a prediction presented as fact.",
      ...parts,
      "Advisory only. Live trading stays off.",
    ].join(" "),
    plan.system || plan.findings || plan.external ? 3500 : 1800,
  );
}
