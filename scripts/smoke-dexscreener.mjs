#!/usr/bin/env node
/**
 * Live DEX Screener API connection tests for Titan.
 * Uses DEXSCREENER_API_URL when set; defaults to https://api.dexscreener.com.
 * Read-only. No trading.
 */
import { setDefaultResultOrder } from "node:dns";
import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

try {
  setDefaultResultOrder("ipv4first");
} catch {
  /* ignore */
}

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");
const OUT_DIR = join(ROOT, "docs/testing-reports/dexscreener-integration");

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

const fileEnv = { ...readEnvFile(join(ROOT, ".env")), ...readEnvFile(join(ROOT, ".env.local")) };
const BASE = (process.env.DEXSCREENER_API_URL || fileEnv.DEXSCREENER_API_URL || "https://api.dexscreener.com").replace(
  /\/$/,
  "",
);
const SYN = process.env.SYN_MINT || "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump";
const WSOL = "So11111111111111111111111111111111111111112";

const results = [];

function record(name, passed, detail) {
  results.push({ name, passed, detail, at: new Date().toISOString() });
  const mark = passed ? "PASS" : "FAIL";
  console.log(`${mark}  ${name}${detail ? ` — ${detail}` : ""}`);
}

async function hit(path, opts = {}) {
  const url = path.startsWith("http") ? path : `${BASE}${path.startsWith("/") ? path : `/${path}`}`;
  const started = Date.now();
  const timeoutMs = opts.timeoutMs || 20_000;
  const retries = opts.retries ?? 3;
  let response = null;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      response = await fetch(url, {
        headers: {
          accept: "application/json",
          "user-agent": "SyNexusTitan/1.5 (DexScreener smoke)",
        },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if ([408, 425, 429, 500, 502, 503, 504].includes(response.status) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        continue;
      }
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (attempt >= retries) break;
      await new Promise((r) => setTimeout(r, 500 * (attempt + 1)));
    }
  }
  if (lastErr || !response) throw lastErr instanceof Error ? lastErr : new Error("dex_unreachable");
  const ms = Date.now() - started;
  let body = null;
  const text = await response.text();
  try {
    body = JSON.parse(text);
  } catch {
    body = text.slice(0, 200);
  }
  return { url, status: response.status, ok: response.ok, ms, body };
}

function pairsFrom(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object" && Array.isArray(body.pairs)) return body.pairs;
  return [];
}

async function main() {
  console.log(`DexScreener smoke @ ${BASE}`);
  console.log(`SYN mint probe: ${SYN}`);
  console.log("");

  // 1) Base reachability
  try {
    const r = await hit("/token-boosts/latest/v1");
    record(
      "base_reachability",
      r.ok && Array.isArray(r.body),
      `HTTP ${r.status} in ${r.ms}ms rows=${Array.isArray(r.body) ? r.body.length : "n/a"}`,
    );
  } catch (err) {
    record("base_reachability", false, err instanceof Error ? err.message : String(err));
  }

  // 2) Token prices / liquidity / mcap / volume / buys-sells (WSOL)
  try {
    const r = await hit(`/tokens/v1/solana/${WSOL}`);
    const pairs = pairsFrom(r.body).filter((p) => (p.chainId || "").toLowerCase() === "solana");
    const top = pairs[0];
    const ok =
      r.ok &&
      top &&
      top.priceUsd != null &&
      top.liquidity?.usd != null &&
      (top.volume?.h24 != null || top.txns?.h24 != null);
    record(
      "token_prices_liquidity_volume_txns",
      Boolean(ok),
      top
        ? `price=${top.priceUsd} liq=${top.liquidity?.usd} vol24h=${top.volume?.h24} buys=${top.txns?.h24?.buys} sells=${top.txns?.h24?.sells} mcap=${top.marketCap ?? top.fdv}`
        : `HTTP ${r.status}`,
    );
  } catch (err) {
    record("token_prices_liquidity_volume_txns", false, err instanceof Error ? err.message : String(err));
  }

  // 3) Pair discovery search
  try {
    const r = await hit(`/latest/dex/search?q=SOL`);
    const pairs = pairsFrom(r.body);
    const sol = pairs.filter((p) => (p.chainId || "").toLowerCase() === "solana");
    record(
      "trading_pair_discovery",
      r.ok && sol.length > 0,
      `HTTP ${r.status} pairs=${pairs.length} solana=${sol.length}`,
    );
  } catch (err) {
    record("trading_pair_discovery", false, err instanceof Error ? err.message : String(err));
  }

  // 4) Token profiles
  try {
    const r = await hit("/token-profiles/latest/v1");
    record(
      "token_profiles_latest",
      r.ok && Array.isArray(r.body) && r.body.length > 0,
      `HTTP ${r.status} rows=${Array.isArray(r.body) ? r.body.length : "n/a"}`,
    );
  } catch (err) {
    record("token_profiles_latest", false, err instanceof Error ? err.message : String(err));
  }

  // 5) Trending metas / categories
  try {
    const r = await hit("/metas/trending/v1");
    record(
      "trending_market_categories",
      r.ok && Array.isArray(r.body),
      `HTTP ${r.status} metas=${Array.isArray(r.body) ? r.body.length : "n/a"}`,
    );
  } catch (err) {
    record("trending_market_categories", false, err instanceof Error ? err.message : String(err));
  }

  // 6) Paid boost detection
  try {
    const [latest, top] = await Promise.all([hit("/token-boosts/latest/v1"), hit("/token-boosts/top/v1")]);
    const ok =
      latest.ok &&
      top.ok &&
      Array.isArray(latest.body) &&
      Array.isArray(top.body) &&
      (latest.body.length > 0 || top.body.length > 0);
    record(
      "paid_token_boost_detection",
      ok,
      `latest=${Array.isArray(latest.body) ? latest.body.length : "n/a"} top=${Array.isArray(top.body) ? top.body.length : "n/a"}`,
    );
  } catch (err) {
    record("paid_token_boost_detection", false, err instanceof Error ? err.message : String(err));
  }

  // 7) Orders endpoint for a boosted token (best-effort)
  try {
    const boosts = await hit("/token-boosts/latest/v1");
    const solBoost = Array.isArray(boosts.body)
      ? boosts.body.find((b) => (b.chainId || "").toLowerCase() === "solana" && b.tokenAddress)
      : null;
    if (!solBoost) {
      record("orders_paid_status", true, "SKIPPED — no Solana boost row to probe (non-blocking)");
    } else {
      const r = await hit(`/orders/v1/solana/${solBoost.tokenAddress}`);
      const orders = Array.isArray(r.body)
        ? r.body
        : r.body && typeof r.body === "object"
          ? [...(Array.isArray(r.body.orders) ? r.body.orders : []), ...(Array.isArray(r.body.boosts) ? r.body.boosts : [])]
          : null;
      record(
        "orders_paid_status",
        r.ok && Array.isArray(orders),
        `HTTP ${r.status} token=${solBoost.tokenAddress} paidRows=${Array.isArray(orders) ? orders.length : "n/a"}`,
      );
    }
  } catch (err) {
    record("orders_paid_status", false, err instanceof Error ? err.message : String(err));
  }

  // 8) SYN mint (project token) — may be thin / missing; report honestly
  try {
    const r = await hit(`/tokens/v1/solana/${SYN}`);
    const pairs = pairsFrom(r.body).filter((p) => (p.chainId || "").toLowerCase() === "solana");
    record(
      "syn_mint_snapshot",
      r.ok,
      pairs.length
        ? `pairs=${pairs.length} price=${pairs[0]?.priceUsd} liq=${pairs[0]?.liquidity?.usd}`
        : `HTTP ${r.status} no Solana pairs (feed empty for SYN — not an API outage)`,
    );
  } catch (err) {
    record("syn_mint_snapshot", false, err instanceof Error ? err.message : String(err));
  }

  // 9) Failover path: latest/dex/tokens
  try {
    const r = await hit(`/latest/dex/tokens/${WSOL}`);
    const pairs = pairsFrom(r.body);
    record(
      "failover_latest_dex_tokens",
      r.ok && pairs.length > 0,
      `HTTP ${r.status} pairs=${pairs.length}`,
    );
  } catch (err) {
    record("failover_latest_dex_tokens", false, err instanceof Error ? err.message : String(err));
  }

  // 10) token-pairs endpoint
  try {
    const r = await hit(`/token-pairs/v1/solana/${WSOL}`);
    const pairs = pairsFrom(r.body);
    record(
      "token_pairs_endpoint",
      r.ok && pairs.length > 0,
      `HTTP ${r.status} pairs=${pairs.length}`,
    );
  } catch (err) {
    record("token_pairs_endpoint", false, err instanceof Error ? err.message : String(err));
  }

  // 11) Community takeovers + recent profile updates (discovery feeds)
  try {
    const [takeovers, updates] = await Promise.all([
      hit("/community-takeovers/latest/v1"),
      hit("/token-profiles/recent-updates/v1"),
    ]);
    record(
      "discovery_feeds",
      takeovers.ok && updates.ok,
      `takeovers=${Array.isArray(takeovers.body) ? takeovers.body.length : "n/a"} updates=${Array.isArray(updates.body) ? updates.body.length : "n/a"}`,
    );
  } catch (err) {
    record("discovery_feeds", false, err instanceof Error ? err.message : String(err));
  }

  const passed = results.filter((r) => r.passed).length;
  const failed = results.filter((r) => !r.passed).length;
  const report = {
    at: new Date().toISOString(),
    base: BASE,
    synMint: SYN,
    liveTrading: false,
    summary: { passed, failed, total: results.length },
    results,
  };

  mkdirSync(OUT_DIR, { recursive: true });
  const jsonPath = join(OUT_DIR, "LIVE-API-RESULTS.json");
  const mdPath = join(OUT_DIR, "DEXSCREENER-INTEGRATION-REPORT.md");
  writeFileSync(jsonPath, JSON.stringify(report, null, 2));

  const md = [
    "# DEX Screener Integration — Live API Report",
    "",
    `Captured: ${report.at}`,
    `Base URL: \`${BASE}\``,
    `Live trading: **OFF**`,
    "",
    `## Summary: ${passed} passed / ${failed} failed / ${results.length} total`,
    "",
    "| Result | Test | Detail |",
    "| --- | --- | --- |",
    ...results.map((r) => `| ${r.passed ? "PASS" : "FAIL"} | ${r.name} | ${String(r.detail || "").replace(/\|/g, "/")} |`),
    "",
    "## Coverage wired in Titan",
    "",
    "- Server client: `lib/server/market/dexscreener.ts` (cache, rate limit, failover)",
    "- Cross-verify: `lib/server/market/crossVerify.ts` (DexScreener + Helius + Birdeye)",
    "- Hera: researchAgents, intelSources, approved tool `dexscreener_market`, voice tools",
    "- Alexis: briefing + modelRouter allow list",
    "- SyNScan: DexScreener assist on gateway screen (never clearance)",
    "- Dashboard / discovery / live token intel / launch watch: shared client paths",
    "",
    "Official docs: https://docs.dexscreener.com/api/reference",
    "",
  ].join("\n");
  writeFileSync(mdPath, md);

  console.log("");
  console.log(`Summary: ${passed} PASS / ${failed} FAIL`);
  console.log(`Wrote ${jsonPath}`);
  console.log(`Wrote ${mdPath}`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
