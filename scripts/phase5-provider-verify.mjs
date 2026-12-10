#!/usr/bin/env node
/**
 * Phase 5 live provider verification (read-only).
 * Loads .env.local + .env.phase5.local but skips [SENSITIVE] placeholders.
 * Distinguishes REAL vs NOT_CONFIGURED vs FAIL.
 */
import { setDefaultResultOrder } from "node:dns";
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

try {
  setDefaultResultOrder("ipv4first");
} catch {
  /* ignore */
}

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "docs/testing-reports/titan-olympus-phase5");
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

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
    if (v === "[SENSITIVE]" || v.startsWith("[SENSITIVE]")) continue; // do not treat placeholders as keys
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const env = {
  ...process.env,
  ...readEnvFile(join(root, ".env")),
  ...readEnvFile(join(root, ".env.phase5.local")),
  ...readEnvFile(join(root, ".env.local")),
  NODE_OPTIONS: [process.env.NODE_OPTIONS, "--dns-result-order=ipv4first"].filter(Boolean).join(" "),
};

const rows = [];
function rec(name, status, detail, extra = {}) {
  rows.push({ name, status, detail, ...extra, at: new Date().toISOString() });
  console.log(`${status.padEnd(16)} ${name} — ${detail}`);
}

async function main() {
  mkdirSync(OUT, { recursive: true });

  // Dex public
  {
    const t0 = Date.now();
    try {
      const r = await fetch(`https://api.dexscreener.com/tokens/v1/solana/${BONK}`, {
        headers: { accept: "application/json", "user-agent": "SyNexusPhase5/1.0" },
        signal: AbortSignal.timeout(20_000),
      });
      const body = await r.json();
      const pairs = Array.isArray(body) ? body : [];
      rec(
        "dexscreener_token",
        r.ok && pairs.length ? "PASS" : "FAIL",
        `${Date.now() - t0}ms HTTP ${r.status} pairs=${pairs.length} price=${pairs[0]?.priceUsd ?? "n/a"}`,
        { ms: Date.now() - t0, kind: "real" },
      );
    } catch (err) {
      rec("dexscreener_token", "FAIL", err instanceof Error ? err.message : "error", { kind: "real" });
    }
  }

  // RugCheck public
  {
    const t0 = Date.now();
    try {
      const r = await fetch(`https://api.rugcheck.xyz/v1/tokens/${BONK}/report/summary`, {
        headers: { accept: "application/json" },
        signal: AbortSignal.timeout(15_000),
      });
      const body = await r.json();
      rec(
        "rugcheck_summary",
        r.ok && (body.score != null || Array.isArray(body.risks)) ? "PASS" : "FAIL",
        `${Date.now() - t0}ms HTTP ${r.status} score=${body.score ?? "n/a"} risks=${Array.isArray(body.risks) ? body.risks.length : 0}`,
        { ms: Date.now() - t0, kind: "real" },
      );
    } catch (err) {
      rec("rugcheck_summary", "FAIL", err instanceof Error ? err.message : "error", { kind: "real" });
    }
  }

  // Birdeye low-CU
  {
    const key = (env.BIRDEYE_API_KEY || env.VITE_BIRDEYE_API_KEY || "").trim();
    if (!key) rec("birdeye_price", "NOT_CONFIGURED", "No Birdeye key in local env files", { kind: "real" });
    else {
      const t0 = Date.now();
      try {
        const r = await fetch(`https://public-api.birdeye.so/defi/price?address=${BONK}`, {
          headers: { accept: "application/json", "X-API-KEY": key, "x-chain": "solana" },
          signal: AbortSignal.timeout(12_000),
        });
        const text = await r.text();
        const quota = /compute units|usage limit/i.test(text);
        const body = JSON.parse(text);
        const price = body?.data?.value ?? body?.data?.price;
        rec(
          "birdeye_price",
          r.ok && typeof price === "number" ? "PASS" : quota ? "QUOTA" : "FAIL",
          `${Date.now() - t0}ms HTTP ${r.status} price=${price ?? "n/a"}${quota ? " (CU)" : ""}`,
          { ms: Date.now() - t0, kind: "real" },
        );
      } catch (err) {
        rec("birdeye_price", "FAIL", err instanceof Error ? err.message : "error", { kind: "real" });
      }
    }
  }

  // Helius
  {
    const key = (env.HELIUS_API_KEY || "").trim();
    if (!key) rec("helius_health", "NOT_CONFIGURED", "HELIUS_API_KEY missing locally", { kind: "real" });
    else {
      const t0 = Date.now();
      try {
        const r = await fetch(`https://mainnet.helius-rpc.com/?api-key=${key}`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
          signal: AbortSignal.timeout(12_000),
        });
        const body = await r.json();
        rec(
          "helius_health",
          r.ok && body.result ? "PASS" : "FAIL",
          `${Date.now() - t0}ms result=${body.result || body.error?.message || r.status}`,
          { ms: Date.now() - t0, kind: "real" },
        );
      } catch (err) {
        rec("helius_health", "FAIL", err instanceof Error ? err.message : "error", { kind: "real" });
      }
    }
  }

  // Nansen / Flux / Gemini — only if real keys present
  for (const [name, present, note] of [
    ["nansen", Boolean((env.NANSEN_API_KEY || "").trim()), "NANSEN_API_KEY"],
    ["flux", Boolean((env.FLUX_RPC_URL || "").trim()?.startsWith?.("https://") || (env.FLUX_API_KEY || "").trim()), "FLUX_RPC_URL"],
    ["gemini", Boolean((env.GEMINI_API_KEY || env.Gemini_API_Key || "").trim()), "Gemini_API_Key"],
  ]) {
    if (!present) {
      rec(
        name,
        "NOT_CONFIGURED",
        `${note} not available as a real local value (Vercel pull stores [SENSITIVE] placeholders). Client wired; live auth unverified until owner syncs key locally.`,
        { kind: "integration_ready" },
      );
    }
  }

  // Module-level probe via tsx for wired clients
  const probeFile = join(root, "scripts/.phase5-modules.tmp.ts");
  writeFileSync(
    probeFile,
    `
import { pingRugcheck, fetchRugcheckSummary } from "../lib/server/market/rugcheck.ts";
import { fetchBirdeyePriceUsd } from "../lib/server/market/birdeye.ts";
import { buildDexMarketBrief, resetDexScreenerClientState } from "../lib/server/market/dexscreener.ts";
import { crossVerifyTokenMarket } from "../lib/server/market/crossVerify.ts";
import { fetchNansenSolanaScreenerBrief } from "../lib/server/market/nansen.ts";
import { probeFluxHealth } from "../lib/server/market/fluxRpc.ts";
import { probeGeminiModels } from "../lib/server/ai/gemini.ts";
import { liveLockdownSnapshot } from "../lib/server/alexis/liveLockdown.ts";

resetDexScreenerClientState();
const mint = "${BONK}";
const env = process.env;
const out: Record<string, unknown> = {};
out.rugPing = await pingRugcheck(env);
out.rug = await fetchRugcheckSummary(mint, env);
out.bird = await fetchBirdeyePriceUsd(mint, env);
out.dex = await buildDexMarketBrief({ address: mint, chainId: "solana", env });
out.cross = await crossVerifyTokenMarket({ address: mint, chainId: "solana", env });
out.nansen = await fetchNansenSolanaScreenerBrief(env);
out.flux = await probeFluxHealth(env);
out.gemini = await probeGeminiModels(env);
out.lockdown = liveLockdownSnapshot(env);
console.log(JSON.stringify(out));
`,
  );
  const r = spawnSync("npx", ["tsx", probeFile], {
    cwd: root,
    encoding: "utf8",
    env,
    timeout: 180_000,
  });
  try {
    const { unlinkSync } = await import("node:fs");
    unlinkSync(probeFile);
  } catch {
    /* ignore */
  }
  if (r.status !== 0) {
    rec("module_probe", "FAIL", (r.stderr || r.stdout || "tsx failed").slice(0, 300), { kind: "real" });
  } else {
    const line = (r.stdout || "").trim().split(/\n/).filter(Boolean).at(-1) || "{}";
    let data;
    try {
      data = JSON.parse(line);
    } catch {
      data = null;
    }
    if (!data) rec("module_probe", "FAIL", "bad json", { kind: "real" });
    else {
      rec("module_rugcheck", data.rug?.ok ? "PASS" : "FAIL", data.rug?.summary?.slice(0, 160) || "", { kind: "real" });
      rec(
        "module_birdeye",
        data.bird?.ok ? "PASS" : data.bird?.freshness === "QUOTA" ? "QUOTA" : data.bird?.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "FAIL",
        data.bird?.summary || "",
        { kind: "real" },
      );
      rec("module_dex", data.dex?.ok ? "PASS" : "FAIL", `freshness=${data.dex?.freshness}`, { kind: "real" });
      rec(
        "module_cross",
        data.cross?.ok ? "PASS" : "FAIL",
        `agreement=${data.cross?.agreement} providers=${JSON.stringify(data.cross?.providers)}`,
        { kind: "real" },
      );
      rec(
        "module_nansen",
        data.nansen?.ok ? "PASS" : data.nansen?.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "FAIL",
        data.nansen?.summary?.slice(0, 160) || "",
        { kind: "real" },
      );
      rec(
        "module_flux",
        data.flux?.ok ? "PASS" : data.flux?.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "FAIL",
        data.flux?.summary?.slice(0, 160) || "",
        { kind: "real" },
      );
      rec(
        "module_gemini",
        data.gemini?.ok ? "PASS" : data.gemini?.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "FAIL",
        data.gemini?.summary?.slice(0, 160) || "",
        { kind: "real" },
      );
      rec(
        "alexis_lockdown",
        data.lockdown?.hardOff && data.lockdown?.mayExecuteRealFills === false ? "PASS" : "FAIL",
        `hardOff=${data.lockdown?.hardOff} mayExecute=${data.lockdown?.mayExecuteRealFills}`,
        { kind: "real" },
      );
      writeFileSync(join(OUT, "PHASE5-MODULE-PROBE.json"), JSON.stringify(data, null, 2));
    }
  }

  const summary = rows.reduce((acc, row) => {
    acc[row.status] = (acc[row.status] || 0) + 1;
    return acc;
  }, {});
  const report = { at: new Date().toISOString(), liveTrading: false, summary, rows };
  writeFileSync(join(OUT, "PHASE5-PROVIDER-VERIFY.json"), JSON.stringify(report, null, 2));
  console.log("\nSummary", summary);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
