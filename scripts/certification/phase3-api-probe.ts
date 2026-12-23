/**
 * Phase 3 — Honest Provider Health vs. Functional Coverage Probe.
 * Never prints secrets; never counts unavailable/degraded providers as PASS.
 */
import { config as loadEnv } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { probeProviderHealth } from "../../lib/server/market/providerHealth.js";
import { snapshotProviderQuotas } from "../../lib/server/market/httpUtil.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
const OUT_DIR = resolve(REPO, "docs/testing-reports/final-testflight-remediation-20261217");

loadEnv({ path: resolve(REPO, ".env.local") });
loadEnv({ path: resolve(REPO, ".env") });

async function probeUrl(id: string, url: string, headers: Record<string, string> = {}) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { headers, signal: AbortSignal.timeout(12_000) });
    return { id, status: res.ok ? "LIVE" : "DEGRADED", http: res.status, ms: Date.now() - t0 };
  } catch (err) {
    return { id, status: "UNAVAILABLE", http: 0, ms: Date.now() - t0, error: err instanceof Error ? err.message : "error" };
  }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const core = await probeProviderHealth(process.env);
  const cgKey = (process.env.COINGECKO_API_KEY || "").trim();
  const cgPro = (process.env.COINGECKO_API_PLAN || "").toLowerCase() === "pro";
  const cgHeaders: Record<string, string> = { accept: "application/json" };
  if (cgKey && cgPro) cgHeaders["x-cg-pro-api-key"] = cgKey;
  else if (cgKey) cgHeaders["x-cg-demo-api-key"] = cgKey;

  const extra = await Promise.all([
    probeUrl(
      "coingecko",
      `${cgKey && cgPro ? "https://pro-api.coingecko.com" : "https://api.coingecko.com"}/api/v3/simple/price?ids=bitcoin,ethereum,solana&vs_currencies=usd`,
      cgHeaders,
    ),
    probeUrl("dexscreener", "https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112"),
    probeUrl("geckoterminal", "https://api.geckoterminal.com/api/v2/networks/solana/trending_pools?page=1", { accept: "application/json" }),
    probeUrl("goplus", "https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"),
    probeUrl("birdeye", "https://public-api.birdeye.so/defi/price?address=So11111111111111111111111111111111111111112", {
      accept: "application/json",
      "x-chain": "solana",
      ...(process.env.BIRDEYE_API_KEY ? { "X-API-KEY": process.env.BIRDEYE_API_KEY.trim() } : {}),
    }),
    probeUrl("synexus_prod_health", "https://www.synexus.pro/api/health"),
    probeUrl("synexus_prod_wire", "https://www.synexus.pro/api/wire?limit=5"),
    probeUrl("synexus_prod_markets", "https://www.synexus.pro/api/markets?limit=5"),
  ]);

  const report = {
    generatedAt: new Date().toISOString(),
    providerHealth: {
      coreRows: core.rows,
      extraEndpoints: extra,
    },
    functionalCoverage: core.functionalCoverage,
    circuitBreakersAndQuotas: snapshotProviderQuotas(),
  };

  writeFileSync(resolve(OUT_DIR, "PHASE3_API_HEALTH.json"), JSON.stringify(report, null, 2));
  console.log("=== PHASE 3 PROVIDER HEALTH (RAW) ===");
  for (const r of core.rows) console.log(`  [${r.status}] ${r.id}: ${r.detail.slice(0, 120)}`);
  for (const e of extra) console.log(`  [${e.status}] ${e.id}: HTTP ${e.http} (${e.ms}ms)`);
  console.log("=== PHASE 3 FUNCTIONAL COVERAGE (SEPARATE) ===");
  for (const f of core.functionalCoverage) {
    console.log(`  [${f.covered ? "COVERED" : "GAP"}] ${f.capability} | primary=${f.primaryProvider}(${f.primaryStatus}) | fallbacks=${f.activeFallbacks.join(",")}`);
  }
  console.log("=== CIRCUIT BREAKERS ===");
  console.log(JSON.stringify(report.circuitBreakersAndQuotas, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
