#!/usr/bin/env node
/**
 * Read-only certification API audit. Never prints secret values.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = join(root, "docs/testing-reports/titan-certification-20261210");

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#")) continue;
    const i = t.indexOf("=");
    if (i === -1) continue;
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const env = { ...readEnvFile(join(root, ".env.local")) };
const rows = [];

async function req(url, init = {}, timeout = 20000) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, text, ms: Date.now() - t0, ok: res.ok, headers: res.headers };
  } catch (err) {
    return { status: "ERR", json: null, text: "", ms: Date.now() - t0, ok: false, error: err instanceof Error ? err.name : "error" };
  }
}

function rec(row) {
  rows.push(row);
  console.log(`${String(row.status).padEnd(18)} ${row.name.padEnd(28)} ${String(row.ms).padStart(6)}ms  ${row.detail}`);
}

async function alchemy(name, url, method, extra = {}) {
  if (!url) {
    rec({ name, status: "NOT_CONFIGURED", ms: 0, detail: "RPC URL missing", configured: false });
    return;
  }
  const r = await req(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params: extra.params ?? [] }),
  });
  const ok = r.ok && r.json && "result" in r.json;
  rec({
    name,
    status: ok ? "PASS" : "FAIL",
    ms: r.ms,
    detail: `HTTP ${r.status}${ok ? "" : " no result"}`,
    configured: true,
    sample: ok ? summarizeResult(r.json.result) : null,
  });
}

function summarizeResult(result) {
  if (typeof result === "string" || typeof result === "number" || typeof result === "boolean") return result;
  if (result && typeof result === "object") {
    if (typeof result.blocks === "number") return { blocks: result.blocks };
    if (typeof result.value === "string" || typeof result.value === "number") return { value: result.value };
  }
  return "present";
}

async function main() {
  mkdirSync(outDir, { recursive: true });

  {
    const r = await req("https://api.dexscreener.com/latest/dex/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
    const pair = r.json?.pairs?.[0];
    rec({
      name: "dexscreener",
      status: r.ok && pair ? "PASS" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status}`,
      configured: true,
      sample: pair ? { symbol: pair.baseToken?.symbol, priceUsd: pair.priceUsd, liquidityUsd: pair.liquidity?.usd, chainId: pair.chainId } : null,
    });
  }
  {
    const r = await req("https://api.rugcheck.xyz/v1/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/report/summary");
    rec({
      name: "rugcheck",
      status: r.ok ? "PASS" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status}`,
      configured: Boolean(env.RUGCHECK_API_KEY),
      sample: r.ok ? { score: r.json?.score ?? r.json?.score_normalised ?? null, rugged: r.json?.rugged ?? null } : null,
    });
  }
  {
    const key = (env.HELIUS_API_KEY || "").trim();
    if (!key) rec({ name: "helius", status: "NOT_CONFIGURED", ms: 0, detail: "HELIUS_API_KEY missing", configured: false });
    else {
      const url = (env.HELIUS_RPC_URL || `https://mainnet.helius-rpc.com/?api-key=${key}`).trim();
      const body = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] });
      const r = await req(url, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body,
      });
      const message = typeof r.text === "string" && !r.json ? r.text.slice(0, 80) : r.json?.error?.message || "";
      const primaryOk = r.ok && r.json && typeof r.json.result === "number";
      let fallbackOk = false;
      let fallbackSlot = null;
      let fallbackName = null;
      if (!primaryOk) {
        const flux = (env.FLUX_RPC_URL || "").trim();
        const alchemy = (env.ALCHEMY_SOLANA_RPC_URL || "").trim();
        for (const [name, target] of [
          ["flux", flux],
          ["alchemy_solana", alchemy],
          ["public", "https://api.mainnet-beta.solana.com"],
        ]) {
          if (!target) continue;
          const headers = { "content-type": "application/json", accept: "application/json" };
          if (name === "flux" && (env.FLUX_API_KEY || "").trim()) headers.Authorization = (env.FLUX_API_KEY || "").trim();
          const fr = await req(target, { method: "POST", headers, body });
          if (fr.ok && typeof fr.json?.result === "number") {
            fallbackOk = true;
            fallbackSlot = fr.json.result;
            fallbackName = name;
            break;
          }
        }
      }
      rec({
        name: "helius",
        status: primaryOk ? "PASS" : fallbackOk ? "DEGRADED" : "FAIL",
        ms: r.ms,
        detail: primaryOk
          ? `HTTP ${r.status} primary`
          : `HTTP ${r.status}${message ? ` ${message}` : ""}${fallbackOk ? `; failover=${fallbackName}` : ""}`,
        configured: true,
        sample: primaryOk ? { slot: r.json.result, source: "helius" } : fallbackOk ? { slot: fallbackSlot, source: fallbackName } : null,
      });
    }
  }

  await alchemy("alchemy_eth", env.ALCHEMY_ETH_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_bnb", env.ALCHEMY_BNB_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_solana", env.ALCHEMY_SOLANA_RPC_URL, "getHealth");
  await alchemy("alchemy_base", env.ALCHEMY_BASE_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_polygon", env.ALCHEMY_POLYGON_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_arbitrum", env.ALCHEMY_ARBITRUM_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_avalanche", env.ALCHEMY_AVALANCHE_RPC_URL, "eth_blockNumber");
  await alchemy("alchemy_bitcoin", env.ALCHEMY_BITCOIN_RPC_URL, "getblockcount");
  if (String(env.ALCHEMY_BITCOIN_CASH_DISABLED || "").toLowerCase() === "true") {
    rec({ name: "alchemy_bitcoin_cash", status: "DISABLED", ms: 0, detail: "ALCHEMY_BITCOIN_CASH_DISABLED=true", configured: Boolean(env.ALCHEMY_BITCOIN_CASH_RPC_URL) });
  } else {
    await alchemy("alchemy_bitcoin_cash", env.ALCHEMY_BITCOIN_CASH_RPC_URL, "getblockcount");
  }

  {
    const key = (env.BIRDEYE_API_KEY || "").trim();
    if (!key) rec({ name: "birdeye", status: "NOT_CONFIGURED", ms: 0, detail: "BIRDEYE_API_KEY missing", configured: false });
    else {
      const base = ((env.BIRDEYE_API_URL || "https://public-api.birdeye.so").trim()).replace(/\/$/, "");
      const r = await req(`${base}/defi/price?address=So11111111111111111111111111111111111111112`, {
        headers: { accept: "application/json", "X-API-KEY": key, "x-chain": "solana" },
      });
      const price = r.json?.data?.value;
      rec({
        name: "birdeye",
        status: r.ok && r.json?.success && typeof price === "number" ? "PASS" : r.status === 429 ? "RATE_LIMITED" : "FAIL",
        ms: r.ms,
        detail: `HTTP ${r.status}`,
        configured: true,
        sample: typeof price === "number" ? { solUsd: price, updateUnixTime: r.json?.data?.updateUnixTime ?? null } : null,
      });
    }
  }

  {
    const raw = (env.FLUX_RPC_URL || "").trim();
    const key = (env.FLUX_API_KEY || "").trim();
    let endpoint = null;
    if (raw.startsWith("https://")) endpoint = raw;
    else if (key.startsWith("https://")) endpoint = key;
    else if (key.length > 6) endpoint = `https://eu.fluxrpc.com?key=${encodeURIComponent(key)}`;
    if (!endpoint) rec({ name: "flux", status: "NOT_CONFIGURED", ms: 0, detail: "Flux endpoint missing", configured: false });
    else {
      const headers = { "content-type": "application/json", accept: "application/json" };
      if (key && !key.startsWith("https://")) headers.Authorization = key;
      const r = await req(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] }),
      });
      rec({
        name: "flux",
        status: r.ok && typeof r.json?.result === "number" ? "PASS" : "FAIL",
        ms: r.ms,
        detail: `HTTP ${r.status}`,
        configured: true,
        sample: typeof r.json?.result === "number" ? { slot: r.json.result } : null,
      });
    }
  }

  {
    const key = (env.JUPITER_API_KEY || "").trim();
    const url = "https://api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000&slippageBps=50";
    const r = await req(url, { headers: { accept: "application/json", ...(key ? { "x-api-key": key } : {}) } });
    rec({
      name: "jupiter",
      status: r.ok && r.json?.outAmount ? "PASS" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status}`,
      configured: Boolean(key),
      sample: r.ok ? { outAmount: r.json?.outAmount ?? null, priceImpactPct: r.json?.priceImpactPct ?? null, routePlan: Array.isArray(r.json?.routePlan) ? r.json.routePlan.length : null } : null,
    });
  }

  {
    const r = await req("https://api.coingecko.com/api/v3/simple/price?ids=solana,bitcoin&vs_currencies=usd&include_last_updated_at=true");
    rec({
      name: "coingecko",
      status: r.ok && typeof r.json?.solana?.usd === "number" ? "PASS" : r.status === 429 ? "RATE_LIMITED" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status} key=${env.COINGECKO_API_KEY ? "set" : "absent_public"}`,
      configured: true,
      sample: r.ok ? { solUsd: r.json?.solana?.usd ?? null, btcUsd: r.json?.bitcoin?.usd ?? null, solUpdated: r.json?.solana?.last_updated_at ?? null } : null,
    });
  }

  {
    const base = (env.RAYDIUM_API_URL || "https://api-v3.raydium.io").replace(/\/$/, "");
    const r = await req(`${base}/pools/info/mint?mint1=So11111111111111111111111111111111111111112&poolType=all&poolSortField=liquidity&sortType=desc&pageSize=1&page=1`);
    const pool = r.json?.data?.data?.[0] || r.json?.data?.[0];
    rec({
      name: "raydium",
      status: r.ok ? "PASS" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status}`,
      configured: Boolean(env.RAYDIUM_API_URL),
      sample: pool ? { id: pool.id ?? null, tvl: pool.tvl ?? pool.liquidity ?? null } : { bodyKeys: r.json ? Object.keys(r.json).slice(0, 6) : [] },
    });
  }

  {
    const r = await req("https://api.gopluslabs.io/api/v1/token_security/1?contract_addresses=0xdac17f958d2ee523a2206206994597c13d831ec7");
    rec({ name: "goplus", status: r.ok ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: true, sample: r.ok ? "report" : null });
  }

  {
    const key = (env.NANSEN_API_KEY || "").trim();
    if (!key) rec({ name: "nansen", status: "NOT_CONFIGURED", ms: 0, detail: "NANSEN_API_KEY empty", configured: false });
    else {
      const base = (env.NANSEN_API_URL || "https://api.nansen.ai").replace(/\/$/, "");
      const r = await req(`${base}/api/v1/token-screener`, {
        method: "POST",
        headers: { accept: "application/json", "content-type": "application/json", apikey: key },
        body: JSON.stringify({ chains: ["solana"], timeframe: "24h", pagination: { page: 1, per_page: 1 } }),
      });
      const code = r.json?.code || "";
      const restricted = r.status === 403 && /insufficient[_ ]credits/i.test(`${code} ${r.json?.message || ""}`);
      rec({
        name: "nansen",
        status: r.ok ? "PASS" : restricted ? "RESTRICTED" : "FAIL",
        ms: r.ms,
        detail: restricted
          ? "HTTP 403 insufficient_credits (key authenticates; plan out of credits)"
          : `HTTP ${r.status}`,
        configured: true,
        sample: r.ok ? { rows: Array.isArray(r.json?.data) ? r.json.data.length : null } : null,
      });
    }
  }

  {
    const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const anon = env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
    if (!url) rec({ name: "supabase", status: "NOT_CONFIGURED", ms: 0, detail: "URL missing", configured: false });
    else {
      const r = await req(`${url.replace(/\/$/, "")}/auth/v1/health`, { headers: { apikey: anon || "" } });
      rec({ name: "supabase", status: r.ok ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: true });
    }
  }

  {
    const key = (env.OPENAI_API_KEY || "").trim();
    if (!key) rec({ name: "openai", status: "NOT_CONFIGURED", ms: 0, detail: "OPENAI_API_KEY missing", configured: false });
    else {
      const r = await req("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
      rec({ name: "openai", status: r.ok ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: true, sample: r.ok ? { modelCount: Array.isArray(r.json?.data) ? r.json.data.length : null } : null });
    }
  }

  {
    const r = await req("https://min-api.cryptocompare.com/data/v2/news/?lang=EN");
    rec({ name: "cryptocompare_news", status: r.ok ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: false });
  }
  {
    const r = await req("https://www.coindesk.com/arc/outboundfeeds/rss/", { headers: { accept: "application/rss+xml, text/xml" } });
    rec({ name: "coindesk_rss", status: r.ok && /<item/i.test(r.text) ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: true });
  }
  {
    const r = await req("https://cointelegraph.com/rss", { headers: { accept: "application/rss+xml, text/xml" } });
    rec({ name: "cointelegraph_rss", status: r.ok && /<item/i.test(r.text) ? "PASS" : "FAIL", ms: r.ms, detail: `HTTP ${r.status}`, configured: true });
  }
  {
    const r = await req("https://en.wikipedia.org/api/rest_v1/page/summary/Solana", {
      headers: { accept: "application/json", "user-agent": "SyNexusHera/1.5 (owner research; read-only)" },
    });
    rec({
      name: "wikipedia",
      status: r.ok && /Solana/i.test(r.json?.title || "") ? "PASS" : "FAIL",
      ms: r.ms,
      detail: `HTTP ${r.status}`,
      configured: true,
      sample: r.ok ? { title: r.json?.title ?? null } : null,
    });
  }

  {
    const key = env.ARKHAM_API_KEY;
    if (!key) {
      rec({ name: "arkham", status: "NOT_CONFIGURED", ms: 0, detail: "ARKHAM_API_KEY missing", configured: false });
    } else {
      const base = (env.ARKHAM_API_URL || "https://api.arkm.com").replace(/\/$/, "");
      const r = await req(`${base}/intelligence/search?query=solana`, {
        headers: { "API-Key": key, accept: "application/json" },
      });
      rec({
        name: "arkham",
        status: r.ok ? "PASS" : "FAIL",
        ms: r.ms,
        detail: `HTTP ${r.status}`,
        configured: true,
        sample: r.ok ? "search" : null,
      });
    }
  }
  {
    const key = env.COINALYZE_API_KEY;
    if (!key) {
      rec({ name: "coinalyze", status: "NOT_CONFIGURED", ms: 0, detail: "COINALYZE_API_KEY missing", configured: false });
    } else {
      const r = await req(`https://api.coinalyze.net/v1/future-markets?api_key=${encodeURIComponent(key)}`);
      rec({
        name: "coinalyze",
        status: r.ok ? "PASS" : "FAIL",
        ms: r.ms,
        detail: `HTTP ${r.status}`,
        configured: true,
        sample: r.ok ? "futures-markets" : null,
      });
    }
  }
  {
    const key = env.SANTIMENT_API_KEY;
    if (!key) {
      rec({ name: "santiment", status: "NOT_CONFIGURED", ms: 0, detail: "SANTIMENT_API_KEY missing", configured: false });
    } else {
      const url = (env.SANTIMENT_API_URL || "https://api.santiment.net/graphql").trim();
      const r = await req(url, {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          "X-Api-Key": key,
          "user-agent": "SyNexusTitan/1.0 (+https://synexus.pro; certification)",
        },
        body: JSON.stringify({
          query:
            '{ getMetric(metric: "daily_active_addresses") { timeseriesDataJson(slug: "bitcoin" from: "utc_now-3d" to: "utc_now" interval: "1d") } }',
        }),
      });
      const series = r.json?.data?.getMetric?.timeseriesDataJson;
      const points = Array.isArray(series) ? series : typeof series === "string" ? (() => { try { return JSON.parse(series); } catch { return []; } })() : [];
      const ok = r.ok && !r.json?.errors && points.length > 0;
      rec({
        name: "santiment",
        status: ok ? "PASS" : "FAIL",
        ms: r.ms,
        detail: `HTTP ${r.status}`,
        configured: true,
        sample: ok
          ? {
              points: points.length,
              latest: points[points.length - 1]?.value ?? null,
              asOf: points[points.length - 1]?.datetime ?? null,
            }
          : null,
      });
    }
  }

  rec({ name: "walletconnect", status: env.VITE_WALLETCONNECT_PROJECT_ID ? "SET" : "MISSING", ms: 0, detail: "project id presence only; no session created", configured: Boolean(env.VITE_WALLETCONNECT_PROJECT_ID) });
  rec({ name: "gmgn", status: "KNOWLEDGE_ONLY", ms: 0, detail: "no runtime API configured", configured: false });
  rec({ name: "elevenlabs", status: env.ELEVENLABS_API_KEY ? "CONFIGURED_UNTESTED" : "NOT_CONFIGURED", ms: 0, detail: env.ELEVENLABS_API_KEY ? "key present" : "ELEVENLABS_API_KEY empty; OpenAI TTS remains the fallback", configured: Boolean(env.ELEVENLABS_API_KEY) });
  rec({ name: "revenuecat", status: env.VITE_REVENUECAT_ARCHIVED === "true" || env.REVENUECAT_ARCHIVED === "true" ? "ARCHIVED" : "CONFIGURED_UNTESTED", ms: 0, detail: "subscription provider archive flags recorded without printing keys", configured: Boolean(env.VITE_REVENUECAT_TEST_API_KEY) });

  const counts = {};
  for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;
  const report = { generatedAt: new Date().toISOString(), counts, rows };
  writeFileSync(join(outDir, "API_AUDIT.json"), JSON.stringify(report, null, 2));
  console.log("SUMMARY", JSON.stringify(counts));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.name : "error");
  process.exit(1);
});
