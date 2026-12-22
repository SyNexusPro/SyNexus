/**
 * Central read-only intelligence routing for Hera.
 * Selects existing providers from the question, runs independent reads in parallel,
 * and returns evidence. It never trades, signs, or invents a missing reading.
 */
import { defaultRunners } from "./approvedTools.js";
import { searchDexPairs } from "../market/dexscreener.js";
import { canonicalSolanaMint } from "../../../src/lib/token/canonicalTokens.js";
import {
  buildDeploymentStatusReport,
  buildOwnerDiagnosticsReport,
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
  const news = /\b(news|headlines?|wire|social|trending|breaking|exploit|hack|world news|macro news)\b/.test(lower);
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
};

async function resolveAddress(query: string, env: Env): Promise<{ address: string; symbol: string | null; note: string } | null> {
  const mint = query.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  if (mint) return { address: mint, symbol: null, note: "" };
  const symbol = candidateSymbol(query);
  if (!symbol) return null;
  const known = KNOWN_SYMBOLS[symbol.toUpperCase()] ?? canonicalSolanaMint(symbol);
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

async function coinGeckoPrice(address: string, env: Env = {}): Promise<string> {
  const key = (env.COINGECKO_API_KEY || "").trim();
  const plan = (env.COINGECKO_API_PLAN || "").trim().toLowerCase();
  const configured = (env.COINGECKO_API_URL || "").trim();
  const pro = plan === "pro" || configured.includes("pro-api.coingecko.com");
  const base = key && pro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const headers: Record<string, string> = { accept: "application/json" };
  if (key && pro) headers["x-cg-pro-api-key"] = key;
  else if (key) headers["x-cg-demo-api-key"] = key;
  const response = await fetch(
    `${base}/simple/token_price/solana?contract_addresses=${encodeURIComponent(address)}&vs_currencies=usd`,
    { headers, signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) return `CoinGecko: UNAVAILABLE (HTTP ${response.status}).`;
  const body = (await response.json()) as Record<string, { usd?: number }>;
  const price = body[address]?.usd ?? body[address.toLowerCase()]?.usd;
  if (typeof price !== "number") return "CoinGecko: no USD price for this contract. Do not invent one.";
  return `CoinGecko USD price: ${price}.`;
}

async function newsHeadlines(env: Env = {}): Promise<string> {
  const { fetchCryptoHeadlines, formatCryptoHeadlines } = await import("../market/cryptoNewsFeed.js");
  const live = formatCryptoHeadlines(await fetchCryptoHeadlines(fetch, env));
  try {
    const { supabaseAdminFromEnv } = await import("../titan/authPlan.js");
    const admin = supabaseAdminFromEnv(env);
    if (admin) {
      const { data } = await admin
        .from("community_wire_items")
        .select("bot_slug, body, created_at")
        .eq("status", "published")
        .order("created_at", { ascending: false })
        .limit(4);
      if (Array.isArray(data) && data.length) {
        const nowMs = Date.now();
        const freshWire = data.filter((row: { created_at?: string }) => {
          const ms = row.created_at ? Date.parse(row.created_at) : NaN;
          return Number.isFinite(ms) && nowMs - ms <= 7 * 24 * 60 * 60_000;
        });
        if (freshWire.length) {
          const wirePosts = freshWire
            .map((row: { bot_slug?: string; body?: string; created_at?: string }) =>
              `[${row.bot_slug ?? "wire"} · ${row.created_at ?? "unknown"}] ${String(row.body ?? "").slice(0, 140)}`,
            )
            .join(" | ");
          return `${live} Fresh Wire desk DB posts: ${wirePosts}`;
        }
        const latestDbAt = (data[0] as { created_at?: string })?.created_at ?? "unknown";
        return `${live} Note: community_wire_items DB latest row is outdated (${latestDbAt}); cite today's LIVE RSS headlines above, not outdated DB rows.`;
      }
    }
  } catch {
    /* live RSS feed remains available even when Supabase is absent */
  }
  return live;
}

function compact(text: string, limit: number): string {
  const cleaned = text.replace(/\s+/g, " ").trim();
  return cleaned.length > limit ? `${cleaned.slice(0, limit - 1)}…` : cleaned;
}

export async function researchHeraQuestion(
  query: string,
  env: Env,
  options?: { owner?: boolean; userId?: string | null },
): Promise<string> {
  const isOwner = options?.owner === true;
  const started = Date.now();
  const { formatDeterministicCalculation } = await import("./deterministicMath.js");
  const calculated = formatDeterministicCalculation(query);
  const plan = planHeraResearch(query);
  const runners = defaultRunners(env);
  const jobs: Array<Promise<string>> = [];
  const evm = query.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0];
  if (evm) jobs.push(runners.alchemyIntel(evm, query).catch(() => "Alchemy: UNAVAILABLE."));
  const major = /\b(bitcoin|btc|ethereum|eth)\b/i.test(query) && !/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(query);

  if (
    isOwner &&
    (plan.system ||
      /\bwhere is\b.+\bimplemented\b/i.test(query) ||
      /\b(improve|propose|fix|change for the better|what should we (?:fix|change|improve))\b/i.test(query))
  ) {
    jobs.push(investigateSyNexus(query, env).catch(() => "System investigation: UNAVAILABLE."));
  }
  if (isOwner && /\b(propose|proposal|owner.?dev|improve|change for the better|awaiting approval)\b/i.test(query)) {
    if (runners.developerStatus) {
      jobs.push(runners.developerStatus().catch(() => "Developer status: UNAVAILABLE."));
    }
  }
  if (isOwner && /\b(diagnostic|diagnostics|system health|health check|system problems?|what(?:'s| is) broken)\b/i.test(query)) {
    jobs.push(buildOwnerDiagnosticsReport(env, options?.userId ?? undefined).catch(() => "Diagnostics: UNAVAILABLE."));
  }
  if (isOwner && /\b(deploy|deployment|vercel|production status|release status|ota)\b/i.test(query)) {
    jobs.push(buildDeploymentStatusReport(env).catch(() => "Deployment status: UNAVAILABLE."));
  }
  if (isOwner && /\b(owner brief|business brief|revenue|signups?|subscriptions?|member counts?|security events?)\b/i.test(query)) {
    if (runners.ownerBrief) jobs.push(runners.ownerBrief().catch(() => "Owner brief: UNAVAILABLE."));
  }
  if (isOwner && plan.findings) jobs.push(collectHeraFindings(env).catch(() => "Proactive findings: UNAVAILABLE."));
  if (plan.external) jobs.push(researchExternalTopic(query).catch(() => "External research: UNAVAILABLE."));
  if (/\b(helius|nansen|shyft)\b/i.test(query)) {
    jobs.push(
      (async () => {
        const { HELIUS_DISABLED, probeShyft } = await import("../helius/client.js");
        const { NANSEN_DISABLED } = await import("../market/nansen.js");
        const notes: string[] = [];
        if (/\bhelius\b/i.test(query)) {
          notes.push(
            HELIUS_DISABLED
              ? "Helius is DISABLED for now (NOT_CONFIGURED; zero requests sent). Do not invent Helius slots or data."
              : "Helius status depends on live RPC probe.",
          );
        }
        if (/\bnansen\b/i.test(query)) {
          notes.push(
            NANSEN_DISABLED
              ? "Nansen is DISABLED for now (NOT_CONFIGURED; zero requests sent). Do not invent Nansen smart-money scores or flows."
              : "Nansen status depends on live probe.",
          );
        }
        if (/\b(shyft|helius)\b/i.test(query)) {
          const shyft = await probeShyft(env).catch(() => null);
          notes.push(
            shyft?.ok
              ? `Shyft Solana RPC is LIVE (slot=${shyft.slot}, as of ${new Date().toISOString()}) as the active replacement Solana RPC.`
              : "Shyft Solana RPC is unavailable right now.",
          );
        }
        return notes.join(" ");
      })(),
    );
  }
  if (plan.news) jobs.push(newsHeadlines(env).catch(() => "News feed: UNAVAILABLE."));
  if (/\b(sentiment|fear\s*(?:&|and)?\s*greed|market mood)\b/i.test(query)) {
    jobs.push(
      (async () => {
        const { fetchFearGreedBrief } = await import("../market/fearGreed.js");
        const fg = await fetchFearGreedBrief(fetch);
        return fg.summary;
      })().catch(() => "Fear & Greed sentiment: UNAVAILABLE. Do not invent sentiment."),
    );
  }
  if (isOwner && /\b(developer status|development jobs?|change proposals?|pending proposals?|what are you (?:building|developing)|self[- ]?(?:improve|upgrade|develop))\b/i.test(query)) {
    jobs.push(runners.developerStatus().catch(() => "Developer status: UNAVAILABLE. Do not invent jobs or proposals."));
  }
  if (plan.sentinels || /\bsentinel status\b/i.test(query)) jobs.push(runners.sentinelStatus());
  if (plan.gateway) jobs.push(runners.gatewayStatus().then((text) => text.replace(/\s+/g, " ").slice(0, 280)));
  if (plan.alexus) jobs.push(runners.alexusLearning());
  if (isOwner && /\b(alexis|spotter|five-agent|trading performance|operational status)\b/i.test(query)) {
    jobs.push(runners.alexisOversight().catch(() => "Alexis oversight: UNAVAILABLE."));
  }
  if (plan.venues || major) jobs.push(runners.venueDesk());
  if (/\b(tvl|defi\s*llama|defillama|protocol tvl|total value locked)\b/i.test(query)) {
    jobs.push(
      runners
        .defillamaTvl(candidateSymbol(query) || "solana")
        .catch(() => "DefiLlama: UNAVAILABLE. Do not invent TVL."),
    );
  }
  const majorPriceAsk =
    /\b(btc|bitcoin|eth|ethereum|sol|solana)\b/i.test(query) &&
    /\b(price|quote|trading at|oracle)\b/i.test(query) &&
    !/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/.test(query);
  if (/\b(pyth|oracle price|oracle feed)\b/i.test(query) || majorPriceAsk) {
    const asset =
      /\b(btc|bitcoin)\b/i.test(query) ? "BTC" : /\b(eth|ethereum)\b/i.test(query) ? "ETH" : /\b(sol|solana)\b/i.test(query) ? "SOL" : "majors";
    jobs.push(runners.pythPrice(asset).catch(() => "Pyth: UNAVAILABLE. Do not invent oracle prices."));
  }
  if (/\b(coinalyze|funding rate|open interest|perp(?:etual)?s? funding)\b/i.test(query)) {
    const asset =
      /\b(btc|bitcoin)\b/i.test(query) ? "BTC" : /\b(eth|ethereum)\b/i.test(query) ? "ETH" : /\b(sol|solana)\b/i.test(query) ? "SOL" : "majors";
    jobs.push(
      runners
        .coinalyzeDerivatives(asset)
        .catch(() => "Coinalyze: UNAVAILABLE. Do not invent funding or open interest."),
    );
  }
  if (/\b(santiment|active addresses|on[- ]chain activity|daily active)\b/i.test(query)) {
    const asset =
      /\b(btc|bitcoin)\b/i.test(query) ? "BTC" : /\b(eth|ethereum)\b/i.test(query) ? "ETH" : /\b(sol|solana)\b/i.test(query) ? "SOL" : "BTC";
    jobs.push(
      runners
        .santimentOnchain({ asset, metric: "daily_active_addresses" })
        .catch(() => "Santiment: UNAVAILABLE. Do not invent on-chain metrics."),
    );
  }
  if (/\b(arkham|entity label|wallet label|address attribution|who (?:owns|is) (?:this|that) (?:wallet|address))\b/i.test(query)) {
    const evmAddr = query.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0];
    const solAddr = query.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
    jobs.push(
      runners
        .arkhamIntel(
          evmAddr
            ? { address: evmAddr, chain: "ethereum" }
            : solAddr
              ? { address: solAddr, chain: "solana" }
              : { query: candidateSymbol(query) || query.slice(0, 48) },
        )
        .catch(() => "Arkham: UNAVAILABLE. Do not invent entity labels."),
    );
  }

  if (plan.market && !evm && !major) {
    jobs.push((async () => {
      const resolved = await resolveAddress(query, env);
      if (!resolved) return "Market research: no token was resolved from the question. Do not invent a price or a safety result.";
      const [cross, gecko] = await Promise.all([
        runners.marketCrossVerify({ address: resolved.address, chainId: "solana" }),
        coinGeckoPrice(resolved.address, env).catch(() => "CoinGecko: UNAVAILABLE."),
      ]);
      return `Resolved ${resolved.symbol || "token"} ${resolved.address}. ${resolved.note} ${cross} ${gecko}`;
    })());
  }
  // Accept common misspellings (SyncScan / CynScan) but product name remains SynScan.
  if (/\b((sync|cyn|syn)[ _-]?scan|synscan|syncscan|cynscan)\b/i.test(query) && !plan.market && !plan.sentinels) {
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
      calculated || "",
      ...parts,
      "Advisory only. Live trading stays off.",
    ].join(" "),
    plan.system || plan.findings || plan.external ? 3500 : 1800,
  );
}
