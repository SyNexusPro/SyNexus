#!/usr/bin/env node
/**
 * Live verify Helius / Nansen / Santiment / Arkham after repair.
 * Never prints secret values. Marks PASS only on real response bodies.
 */
import { readFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const outDir = join(root, "docs/testing-reports/titan-four-api-repair-20261215");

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

const env = { ...process.env, ...readEnvFile(join(root, ".env.local")) };
for (const [k, v] of Object.entries(env)) {
  if (typeof v === "string") process.env[k] = v;
}

const { probeHelius, lastSolanaRpcSource } = await import(pathToFileURL(join(root, "lib/server/helius/client.ts")).href);
const { fetchNansenSolanaScreenerBrief } = await import(pathToFileURL(join(root, "lib/server/market/nansen.ts")).href);
const { fetchSantimentMetricBrief, fetchSantimentMajorsBrief } = await import(
  pathToFileURL(join(root, "lib/server/market/santiment.ts")).href
);
const { fetchArkhamProbeBrief, arkhamConfigured } = await import(pathToFileURL(join(root, "lib/server/market/arkham.ts")).href);

const rows = [];

function rec(row) {
  rows.push(row);
  console.log(`${String(row.status).padEnd(14)} ${row.id.padEnd(12)} ${row.detail}`);
}

const helius = await probeHelius(env);
rec({
  id: "helius",
  status: !helius.configured ? "NOT_CONFIGURED" : helius.ok ? (helius.reason === "quota_fallback" ? "DEGRADED" : "PASS") : "FAIL",
  detail: `reason=${helius.reason} source=${helius.source || lastSolanaRpcSource()} slot=${helius.slot ?? "n/a"}`,
  sample: helius.ok ? { slot: helius.slot, source: helius.source } : null,
  hera: "market_cross_verify / Solana RPC",
  alexis: "spotterMonitor / paper desk",
});

const nansen = await fetchNansenSolanaScreenerBrief(env);
rec({
  id: "nansen",
  status: nansen.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : nansen.ok ? "PASS" : nansen.freshness === "RESTRICTED" ? "RESTRICTED" : "FAIL",
  detail: nansen.summary.slice(0, 180),
  sample: nansen.ok ? { freshness: nansen.freshness } : null,
  hera: "market_cross_verify",
  alexis: "spotter + briefing",
});

const santiment = await fetchSantimentMetricBrief({ asset: "SOL", metric: "daily_active_addresses" }, env);
const majors = await fetchSantimentMajorsBrief(env);
rec({
  id: "santiment",
  status: santiment.freshness === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : santiment.ok ? "PASS" : "FAIL",
  detail: santiment.summary.slice(0, 180),
  sample: santiment.ok ? { latest: santiment.latest, asOf: santiment.asOf, points: santiment.points, majorsPreview: majors.split("\n").slice(0, 4) } : null,
  hera: "santiment_onchain / venue_desk",
  alexis: "paper briefing",
});

const arkham = await fetchArkhamProbeBrief(env);
rec({
  id: "arkham",
  status:
    !arkhamConfigured(env)
      ? "NOT_CONFIGURED"
      : arkham.ok
        ? "PASS"
        : arkham.freshness === "RESTRICTED"
          ? "RESTRICTED"
          : "FAIL",
  detail: arkham.summary.slice(0, 180),
  sample: arkham.ok ? { freshness: arkham.freshness } : null,
  hera: "arkham_intel tool",
  alexis: "spotter + briefing",
});

mkdirSync(outDir, { recursive: true });
const report = {
  generatedAt: new Date().toISOString(),
  note: "PASS requires real upstream data. Secrets never printed.",
  localKeyPresence: {
    HELIUS_API_KEY: Boolean((env.HELIUS_API_KEY || "").trim()),
    NANSEN_API_KEY: Boolean((env.NANSEN_API_KEY || "").trim()),
    SANTIMENT_API_KEY: Boolean((env.SANTIMENT_API_KEY || "").trim()),
    ARKHAM_API_KEY: Boolean((env.ARKHAM_API_KEY || "").trim()),
    FLUX_RPC_URL: Boolean((env.FLUX_RPC_URL || "").trim()),
    ALCHEMY_SOLANA_RPC_URL: Boolean((env.ALCHEMY_SOLANA_RPC_URL || "").trim()),
  },
  rows,
};
writeFileSync(join(outDir, "FOUR_API_VERIFY.json"), JSON.stringify(report, null, 2));
console.log("\nWrote", join(outDir, "FOUR_API_VERIFY.json"));
console.log("SUMMARY", Object.fromEntries(rows.map((r) => [r.id, r.status])));
