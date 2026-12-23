/**
 * Read-only comprehensive API, Wire, and Production baseline probe.
 * Respects free-tier allowances, never purchases credits, never prints secrets.
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";
import { probeProviderHealth } from "../../lib/server/market/providerHealth.js";
import { probeShyft, probeHelius } from "../../lib/server/helius/client.js";
import { fetchBirdeyePriceUsd } from "../../lib/server/market/birdeye.js";
import { buildDexMarketBrief } from "../../lib/server/market/dexscreener.js";
import { fetchRaydiumMarket } from "../../lib/server/market/raydiumMarket.js";
import { assessSwap } from "../../lib/server/market/buyGate.js";
import { probeAllAlchemyNetworks } from "../../lib/server/alchemy/client.js";
import { fetchCryptoHeadlines } from "../../lib/server/market/cryptoNewsFeed.js";
import { collectWireCandidates } from "../../lib/server/wire/sources.js";

const env = process.env as Record<string, string | undefined>;
const WSOL = "So11111111111111111111111111111111111111112";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

async function timed<T>(fn: () => Promise<T>): Promise<{ ms: number; value?: T; error?: string }> {
  const t0 = Date.now();
  try {
    const value = await fn();
    return { ms: Date.now() - t0, value };
  } catch (err) {
    return { ms: Date.now() - t0, error: err instanceof Error ? err.message : String(err) };
  }
}

async function httpCheck(url: string, init?: RequestInit) {
  return timed(async () => {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(12_000) });
    return { status: res.status, ok: res.ok, contentType: res.headers.get("content-type") || "" };
  });
}

async function main() {
  const out: Record<string, unknown> = { generatedAt: new Date().toISOString() };

  // 1. Central providerHealth
  out.providerHealth = await timed(() => probeProviderHealth(env));

  // 2. Key individual probes not covered directly in providerHealth
  const cgKey = (env.COINGECKO_API_KEY || "").trim();
  const cgHeaders: Record<string, string> = { accept: "application/json" };
  if (cgKey) cgHeaders["x-cg-demo-api-key"] = cgKey;

  const jupKey = (env.JUPITER_API_KEY || "").trim();
  const openaiKey = (env.OPENAI_API_KEY || "").trim();
  const elevenKey = (env.ELEVENLABS_API_KEY || "").trim();
  const lfPub = (env.LANGFUSE_PUBLIC_KEY || "").trim();
  const lfSec = (env.LANGFUSE_SECRET_KEY || "").trim();
  const lfHost = (env.LANGFUSE_BASE_URL || env.LANGFUSE_HOST || "https://cloud.langfuse.com").replace(/\/$/, "");

  const [
    helius, shyft, birdeye, dex, raydium, goplus, gecko, coingecko, jupPro, openai, eleven, langfuse, alchemy,
    cryptocompare, headlines, wireCandidates,
  ] = await Promise.all([
    timed(() => probeHelius(env)),
    timed(() => probeShyft(env)),
    timed(() => fetchBirdeyePriceUsd(WSOL, env)),
    timed(() => buildDexMarketBrief({ address: BONK, chainId: "solana", env })),
    timed(() => fetchRaydiumMarket(BONK, env)),
    timed(() => assessSwap(BONK, fetch, new Date(), env)),
    httpCheck("https://api.geckoterminal.com/api/v2/networks/solana/tokens/So11111111111111111111111111111111111111112", { headers: { accept: "application/json" } }),
    httpCheck("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd", { headers: cgHeaders }),
    httpCheck("https://api.jup.ag/tokens/v2/search?query=SOL", { headers: jupKey ? { "x-api-key": jupKey } : {} }),
    openaiKey ? httpCheck("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${openaiKey}` } }) : Promise.resolve({ ms: 0, value: { status: 0, ok: false, contentType: "not_configured" } }),
    elevenKey ? httpCheck("https://api.elevenlabs.io/v1/user", { headers: { "xi-api-key": elevenKey } }) : Promise.resolve({ ms: 0, value: { status: 0, ok: false, contentType: "not_configured" } }),
    lfPub && lfSec ? httpCheck(`${lfHost}/api/public/health`, { headers: { authorization: `Basic ${Buffer.from(`${lfPub}:${lfSec}`).toString("base64")}` } }) : Promise.resolve({ ms: 0, value: { status: 0, ok: false, contentType: "not_configured" } }),
    timed(() => probeAllAlchemyNetworks(env, fetch, { includeTestnets: false })),
    httpCheck("https://min-api.cryptocompare.com/data/v2/news/?lang=EN&extraParams=synexus-audit"),
    timed(() => fetchCryptoHeadlines(fetch, env)),
    timed(() => collectWireCandidates(fetch)),
  ]);

  out.individual = {
    helius,
    shyft,
    birdeye: { ms: birdeye.ms, ok: birdeye.value?.ok, freshness: birdeye.value?.freshness, priceUsd: birdeye.value?.priceUsd },
    dexscreener: { ms: dex.ms, ok: dex.value?.ok, freshness: dex.value?.freshness, priceUsd: dex.value?.pair?.priceUsd },
    raydium: { ms: raydium.ms, ok: raydium.value?.ok, priceUsd: raydium.value?.priceUsd },
    goplus: { ms: goplus.ms, allowed: goplus.value?.allowed, guarantee: goplus.value?.guarantee, note: goplus.value?.note?.slice(0, 140) },
    geckoterminal: gecko,
    coingecko,
    jupiterPro: jupPro,
    openai,
    elevenlabs: eleven,
    langfuse,
    alchemy: {
      ms: alchemy.ms,
      count: alchemy.value?.length,
      rows: alchemy.value?.map((r) => ({ network: r.network, ok: r.ok, reason: r.reason, block: r.blockNumber })),
    },
  };

  // 3. Individual Wire RSS feeds
  const rssFeeds: Array<[string, string]> = [
    ["cointelegraph", "https://cointelegraph.com/rss"],
    ["decrypt", "https://decrypt.co/feed"],
    ["coindesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
    ["bitcoinmagazine", "https://bitcoinmagazine.com/.rss/full/"],
    ["bbc_world", "https://feeds.bbci.co.uk/news/world/rss.xml"],
    ["nyt_world", "https://rss.nytimes.com/services/xml/rss/nyt/World.xml"],
    ["bbc_business", "https://feeds.bbci.co.uk/news/business/rss.xml"],
  ];
  const wireFeeds: Record<string, unknown> = {};
  for (const [name, url] of rssFeeds) {
    wireFeeds[name] = await timed(async () => {
      const res = await fetch(url, { signal: AbortSignal.timeout(10_000), headers: { accept: "application/rss+xml, application/xml, text/xml" } });
      const text = res.ok ? await res.text() : "";
      const itemCount = (text.match(/<item\b/gi) || []).length;
      const pubMatch = text.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i);
      const newestPub = pubMatch ? pubMatch[1].replace(/<!\[CDATA\[|\]\]>/g, "").trim() : null;
      return { status: res.status, ok: res.ok, itemCount, newestPub };
    });
  }
  out.wireFeeds = wireFeeds;
  out.cryptocompare = cryptocompare;
  out.cryptoHeadlines = { ms: headlines.ms, count: headlines.value?.length ?? 0, sample: (headlines.value || []).slice(0, 3) };
  out.wireCandidates = {
    ms: wireCandidates.ms,
    count: wireCandidates.value?.length ?? 0,
    byBot: (wireCandidates.value || []).reduce((acc: Record<string, number>, c) => {
      acc[c.bot] = (acc[c.bot] || 0) + 1;
      return acc;
    }, {}),
    sample: (wireCandidates.value || []).slice(0, 5).map((c) => ({
      bot: c.bot,
      publishedAt: c.publishedAt,
      hasUrl: Boolean(c.sourceUrl),
      body: c.body.slice(0, 100),
    })),
  };

  // 4. Supabase Wire table freshness check
  const sbUrl = (env.SUPABASE_URL || env.VITE_SUPABASE_URL || "").trim();
  const sbKey = (env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
  if (sbUrl && sbKey) {
    const sb = createClient(sbUrl, sbKey, { auth: { persistSession: false } });
    const { data: wireRows, error: wireErr, count } = await sb
      .from("community_wire_items")
      .select("id, bot_slug, created_at, source_url, status", { count: "exact" })
      .order("created_at", { ascending: false })
      .limit(5);
    out.supabaseWire = {
      ok: !wireErr,
      error: wireErr?.message || null,
      totalCount: count ?? null,
      latest: (wireRows || []).map((r) => ({ bot: r.bot_slug, createdAt: r.created_at, status: r.status, hasUrl: Boolean(r.source_url) })),
    };
  }

  // 5. Production website probes
  const prodUrls = [
    "https://www.synexus.pro/",
    "https://www.synexus.pro/news",
    "https://www.synexus.pro/markets",
    "https://www.synexus.pro/community",
    "https://www.synexus.pro/api/markets/pulse",
    "https://www.synexus.pro/api/dashboard",
    "https://www.synexus.pro/api/cron/wire-desk",
  ];
  const prod: Record<string, unknown> = {};
  for (const u of prodUrls) {
    prod[u] = await httpCheck(u);
  }
  out.prod = prod;

  const outDir = path.resolve("docs/testing-reports/final-intelligence-wire-audit-20261218");
  fs.mkdirSync(outDir, { recursive: true });
  const target = path.join(outDir, "BASELINE_PROBE.json");
  fs.writeFileSync(target, JSON.stringify(out, null, 2));
  console.log("WROTE", target);
  const ph = (out.providerHealth as { value?: { rows?: Array<{ id: string; status: string }> } }).value?.rows ?? [];
  console.log("ProviderHealth:", ph.map((r) => `${r.id}=${r.status}`).join(", "));
  console.log("Individual:", JSON.stringify({
    helius: (out.individual as any).helius.value,
    shyft: (out.individual as any).shyft.value,
    birdeye: (out.individual as any).birdeye,
    dex: (out.individual as any).dexscreener,
    raydium: (out.individual as any).raydium,
    goplus: (out.individual as any).goplus,
    gecko: (out.individual as any).geckoterminal.value,
    coingecko: (out.individual as any).coingecko.value,
    jupPro: (out.individual as any).jupiterPro.value,
    openai: (out.individual as any).openai.value,
    elevenlabs: (out.individual as any).elevenlabs.value,
    langfuse: (out.individual as any).langfuse.value,
  }));
  console.log("Alchemy:", JSON.stringify((out.individual as any).alchemy));
  console.log("SupabaseWire:", JSON.stringify(out.supabaseWire));
  console.log("WireFeeds:", Object.entries(wireFeeds as Record<string, any>).map(([k, v]) => `${k}:${v.value?.status}(${v.value?.itemCount})`).join(", "));
  console.log("CryptoCompare:", JSON.stringify((out.cryptocompare as any).value), "Headlines:", (out.cryptoHeadlines as any).count, "WireCandidates:", (out.wireCandidates as any).count);
  console.log("Prod:", Object.entries(prod as Record<string, any>).map(([k, v]) => `${k.replace("https://www.synexus.pro", "")}:${v.value?.status}`).join(", "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
