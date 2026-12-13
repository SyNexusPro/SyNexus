#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createRequire } from "node:module";

function loadEnvLocal() {
  const env = { ...process.env };
  for (const line of readFileSync(new URL("../.env.local", import.meta.url), "utf8").split(/\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1);
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    if (k && env[k] == null) env[k] = v;
  }
  return env;
}

async function main() {
  const require = createRequire(import.meta.url);
  // Use tsx register via dynamic import of compiled-less TS through tsx CLI normally.
  // This script is invoked as: npx tsx scripts/smoke-alchemy-intel.mjs
  const env = loadEnvLocal();
  const { buildAlchemyWalletBrief } = await import("../lib/server/alchemy/intelligence.ts");
  const { buildAlexisBriefing } = await import("../lib/server/alexis/intelligence.ts");
  const { selectChainProvider } = await import("../lib/server/alchemy/providerRouter.ts");
  const { assessEvmToken } = await import("../lib/server/market/evmBuyGate.ts");
  const { liveLockdownSnapshot } = await import("../lib/server/alexis/liveLockdown.ts");

  const addr = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
  const t0 = Date.now();
  const brief = await buildAlchemyWalletBrief({ address: addr, network: "eth-mainnet", env, question: "ethereum wallet" });
  const t1 = Date.now();
  const fail = await buildAlchemyWalletBrief({ address: addr, network: "eth-mainnet", env: {}, question: "ethereum" });
  const t2 = Date.now();
  const alexis = await buildAlexisBriefing({
    question: `paper briefing for ${addr} on ethereum`,
    env,
    simulatedWalletSol: 1,
  });
  const t3 = Date.now();
  const security = await assessEvmToken(addr, "eth-mainnet", fetch, env);
  const lockdown = liveLockdownSnapshot(env);
  const route = selectChainProvider({ network: "solana-mainnet", env });

  const report = {
    alchemyOk: brief.ok,
    alchemyFreshness: brief.freshness,
    alchemyMs: t1 - t0,
    alchemySummaryHasSecret: /alchemy\.com\/v2\/[A-Za-z0-9]{10,}/.test(brief.summary),
    unavailableWithoutKey: !fail.ok,
    unavailableMs: t2 - t1,
    alexisSimulationOnly: alexis.simulationOnly,
    alexisMayLive: alexis.lockdown.mayExecuteRealFills,
    alexisMs: t3 - t2,
    goplusAllowed: security.allowed,
    goplusGuarantee: security.guarantee,
    classifiedSafeNever: security.guarantee === false,
    solanaPrimary: route.primary,
    lockdownHardOff: lockdown.hardOff,
    mayExecuteRealFills: lockdown.mayExecuteRealFills,
  };
  console.log(JSON.stringify(report, null, 2));
  if (report.alchemySummaryHasSecret) process.exitCode = 2;
  if (report.mayExecuteRealFills) process.exitCode = 3;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
