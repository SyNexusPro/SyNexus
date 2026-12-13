/**
 * Multi-network Alchemy connectivity check (read-only).
 *   npm run alchemy:check
 * Never prints secret values.
 */
import { readFileSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const DEMO_EVM = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
const USDC_ETH = "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48";

const NETWORKS = [
  { id: "eth-mainnet", env: "ALCHEMY_ETH_RPC_URL", family: "evm", lane: "mainnet", host: "eth-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "base-mainnet", env: "ALCHEMY_BASE_RPC_URL", family: "evm", lane: "mainnet", host: "base-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "polygon-mainnet", env: "ALCHEMY_POLYGON_RPC_URL", family: "evm", lane: "mainnet", host: "polygon-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "bnb-mainnet", env: "ALCHEMY_BNB_RPC_URL", family: "evm", lane: "mainnet", host: "bnb-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "avalanche-mainnet", env: "ALCHEMY_AVALANCHE_RPC_URL", family: "evm", lane: "mainnet", host: "avax-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "arbitrum-mainnet", env: "ALCHEMY_ARBITRUM_RPC_URL", family: "evm", lane: "mainnet", host: "arb-mainnet.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "solana-mainnet", env: "ALCHEMY_SOLANA_RPC_URL", family: "solana", lane: "mainnet", host: null, probe: "getSlot" },
  { id: "bitcoin-mainnet", env: "ALCHEMY_BITCOIN_RPC_URL", family: "utxo", lane: "mainnet", host: "bitcoin-mainnet.g.alchemy.com", probe: "getblockcount" },
  { id: "bitcoin-cash-mainnet", env: "ALCHEMY_BITCOIN_CASH_RPC_URL", family: "utxo", lane: "mainnet", host: "bitcoin-cash-mainnet.g.alchemy.com", probe: "getblockcount" },
  { id: "eth-sepolia", env: "ALCHEMY_ETH_SEPOLIA_RPC_URL", family: "evm", lane: "testnet", host: "eth-sepolia.g.alchemy.com", probe: "eth_blockNumber" },
  { id: "base-sepolia", env: "ALCHEMY_BASE_SEPOLIA_RPC_URL", family: "evm", lane: "testnet", host: "base-sepolia.g.alchemy.com", probe: "eth_blockNumber" },
];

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

function redact(text, key) {
  let out = String(text || "");
  if (key) out = out.split(key).join("[REDACTED]");
  return out.replace(/g\.alchemy\.com\/v2\/[A-Za-z0-9_-]+/gi, "g.alchemy.com/v2/[REDACTED]");
}

function resolveUrl(net, env, key) {
  const explicit = (env[net.env] || "").trim();
  if (explicit.startsWith("https://")) return { url: explicit, source: net.env };
  if (net.family === "solana") return { url: "", source: "none" };
  if (key && net.host) return { url: `https://${net.host}/v2/${key}`, source: "ALCHEMY_API_KEY" };
  return { url: "", source: "none" };
}

async function rpc(url, method, params, key) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.error) {
    throw new Error(redact(body?.error?.message || `HTTP ${response.status}`, key));
  }
  return body.result;
}

async function main() {
  const env = {
    ...readEnvFile(join(root, ".env")),
    ...readEnvFile(join(root, ".env.local")),
    ...readEnvFile(join(root, ".env.alchemy.local")),
    ...process.env,
  };
  const key = (env.ALCHEMY_API_KEY || "").trim();

  console.log("Alchemy multi-network smoke (read-only) — secrets never printed");
  console.log(`ALCHEMY_API_KEY: ${key ? `present (len=${key.length})` : "MISSING"}`);
  console.log("Optimism: excluded by policy");
  console.log("Solana primary: Helius (Alchemy Solana secondary only)\n");

  const rows = [];
  for (const net of NETWORKS) {
    const { url, source } = resolveUrl(net, env, key);
    const row = {
      id: net.id,
      lane: net.lane,
      family: net.family,
      envVar: net.env,
      credential: url ? "configured" : "missing",
      source,
      probeOk: false,
      capabilities: {},
      detail: "",
    };
    if (!url) {
      row.detail = "credential_missing";
      rows.push(row);
      continue;
    }
    try {
      const result = await rpc(url, net.probe, [], key);
      const ok =
        net.probe === "eth_blockNumber"
          ? typeof result === "string"
          : typeof result === "number";
      row.probeOk = ok;
      row.detail = ok ? "probe_ok" : "unexpected_probe_shape";
      row.capabilities.probe = ok;

      if (ok && net.family === "evm") {
        try {
          await rpc(url, "eth_getBalance", [DEMO_EVM, "latest"], key);
          row.capabilities.nativeBalance = true;
        } catch (e) {
          row.capabilities.nativeBalance = false;
          row.detail += `; balance=${redact(e.message, key)}`;
        }
        try {
          const tokens = await rpc(url, "alchemy_getTokenBalances", [DEMO_EVM, "erc20"], key);
          row.capabilities.tokenBalances = Array.isArray(tokens?.tokenBalances);
        } catch (e) {
          row.capabilities.tokenBalances = false;
          row.detail += `; tokens=${redact(e.message, key)}`;
        }
        if (net.id === "eth-mainnet") {
          try {
            const meta = await rpc(url, "alchemy_getTokenMetadata", [USDC_ETH], key);
            row.capabilities.tokenMetadata = Boolean(meta?.symbol || meta?.name);
          } catch {
            row.capabilities.tokenMetadata = false;
          }
        }
      }
      if (ok && net.family === "utxo") {
        row.capabilities.utxoProbe = true;
      }
      if (ok && net.family === "solana") {
        row.capabilities.secondarySlot = true;
        row.detail += "; helius_remains_primary";
      }
    } catch (e) {
      row.probeOk = false;
      row.detail = redact(e.message, key);
    }
    rows.push(row);
  }

  console.log("Results:");
  let missing = 0;
  let failed = 0;
  let operational = 0;
  for (const r of rows) {
    const mark = r.probeOk ? "PASS" : r.credential === "missing" ? "MISS" : "FAIL";
    if (r.credential === "missing") missing += 1;
    else if (!r.probeOk) failed += 1;
    else operational += 1;
    console.log(`  ${mark}  ${r.id.padEnd(22)} ${r.lane.padEnd(8)} ${r.detail}`);
  }

  const report = {
    at: new Date().toISOString(),
    optimism: "excluded",
    solanaPrimary: "helius",
    liveTrading: false,
    readOnly: true,
    summary: { operational, missingCredentials: missing, failedProbes: failed },
    networks: rows,
    testflightReady: false,
    testflightNote:
      "Alchemy is server-side intelligence only. TestFlight readiness still depends on store/archive/keystore gates — not on Alchemy alone.",
  };

  const outDir = join(root, "docs/testing-reports/titan-ai-exam-phase4");
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, "ALCHEMY_MULTINET_SMOKE.json"), JSON.stringify(report, null, 2));
  console.log(`\nWrote docs/testing-reports/titan-ai-exam-phase4/ALCHEMY_MULTINET_SMOKE.json`);
  console.log(`Operational=${operational} missing=${missing} failed=${failed}`);
  console.log("No transactions were sent. Mainnet remains read-only.");

  if (!key && missing === NETWORKS.length) process.exit(1);
  if (failed > 0) process.exit(2);
}

main().catch((err) => {
  console.error(redact(err?.message || String(err), process.env.ALCHEMY_API_KEY));
  process.exit(1);
});
