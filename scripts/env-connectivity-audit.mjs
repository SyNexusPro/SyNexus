#!/usr/bin/env node
/**
 * Read-only provider connectivity audit.
 * Loads .env.local. Never prints secret values.
 */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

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
    if (v === "[SENSITIVE]" || v.startsWith("[SENSITIVE]")) continue;
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const env = { ...process.env, ...readEnvFile(join(root, ".env.local")) };
const rows = [];

function rec(name, status, ms, detail) {
  rows.push({ name, status, ms, detail });
  console.log(`${status.padEnd(16)} ${name.padEnd(24)} ${String(ms).padStart(6)}ms  ${detail}`);
}

async function req(url, init = {}, timeout = 20000) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeout) });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* ignore */ }
    return { status: res.status, json, ms: Date.now() - t0, ok: res.ok };
  } catch (err) {
    return { status: "ERR", json: null, ms: Date.now() - t0, ok: false, error: err instanceof Error ? err.name : "error" };
  }
}

function fluxEndpoint() {
  const raw = (env.FLUX_RPC_URL || "").trim();
  const key = (env.FLUX_API_KEY || "").trim();
  if (raw.startsWith("https://")) {
    if (raw.includes("key=") || !key || key.startsWith("https://")) return raw.includes("key=") ? raw : raw;
    const join = raw.includes("?") ? "&" : "?";
    return `${raw}${join}key=${encodeURIComponent(key)}`;
  }
  if (key.startsWith("https://")) return key;
  if (key.length > 6) return `https://eu.fluxrpc.com?key=${encodeURIComponent(key)}`;
  return null;
}

async function main() {
  {
    const r = await req("https://api.dexscreener.com/latest/dex/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
    rec("dexscreener", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
  }
  {
    const r = await req("https://api.rugcheck.xyz/v1/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/report/summary");
    rec("rugcheck", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
  }
  {
    const key = (env.HELIUS_API_KEY || "").trim();
    if (!key) rec("helius", "NOT_CONFIGURED", 0, "HELIUS_API_KEY missing");
    else {
      const url = (env.HELIUS_RPC_URL || `https://mainnet.helius-rpc.com/?api-key=${key}`).trim();
      const r = await req(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
      });
      rec("helius", r.ok && r.json && "result" in r.json ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
    }
  }
  for (const [name, url, method] of [
    ["alchemy_eth", env.ALCHEMY_ETH_RPC_URL, "eth_blockNumber"],
    ["alchemy_bnb", env.ALCHEMY_BNB_RPC_URL, "eth_blockNumber"],
    ["alchemy_solana", env.ALCHEMY_SOLANA_RPC_URL, "getHealth"],
    ["alchemy_base", env.ALCHEMY_BASE_RPC_URL, "eth_blockNumber"],
    ["alchemy_polygon", env.ALCHEMY_POLYGON_RPC_URL, "eth_blockNumber"],
  ]) {
    if (!url) {
      rec(name, "NOT_CONFIGURED", 0, "RPC URL missing");
      continue;
    }
    const r = await req(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method }),
    });
    rec(name, r.ok && r.json && "result" in r.json ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
  }
  {
    const key = (env.BIRDEYE_API_KEY || "").trim();
    if (!key) rec("birdeye", "NOT_CONFIGURED", 0, "BIRDEYE_API_KEY missing");
    else {
      const base = ((env.BIRDEYE_API_URL || "https://public-api.birdeye.so").trim()).replace(/\/$/, "");
      const r = await req(`${base}/defi/price?address=So11111111111111111111111111111111111111112`, {
        headers: { accept: "application/json", "X-API-KEY": key, "x-chain": "solana" },
      });
      if (r.ok && r.json?.success) rec("birdeye", "PASS", r.ms, "price ok");
      else if (r.status === 400 || r.status === 429) rec("birdeye", "QUOTA_OR_REJECT", r.ms, `HTTP ${r.status}`);
      else rec("birdeye", "FAIL", r.ms, `HTTP ${r.status}`);
    }
  }
  {
    const endpoint = fluxEndpoint();
    if (!endpoint) rec("flux", "NOT_CONFIGURED", 0, "FLUX_RPC_URL and FLUX_API_KEY empty locally");
    else {
      const key = (env.FLUX_API_KEY || "").trim();
      const headers = { "content-type": "application/json", accept: "application/json" };
      if (key && !key.startsWith("https://")) headers.Authorization = key;
      const r = await req(endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getSlot", params: [] }),
      });
      const slotOk = r.ok && typeof r.json?.result === "number";
      rec("flux", slotOk ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}${r.json?.error?.message ? " rpc_error" : ""}`);
    }
  }
  {
    const key = (env.JUPITER_API_KEY || "").trim();
    const url = "https://api.jup.ag/swap/v1/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000&slippageBps=50";
    const r = await req(url, { headers: { accept: "application/json", ...(key ? { "x-api-key": key } : {}) } });
    rec("jupiter", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
  }
  {
    const r = await req("https://api.coingecko.com/api/v3/ping");
    rec("coingecko", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status} key=${env.COINGECKO_API_KEY ? "set" : "absent_public_ok"}`);
  }
  {
    const r = await req("https://api.gopluslabs.io/api/v1/token_security/1?contract_addresses=0xdac17f958d2ee523a2206206994597c13d831ec7");
    rec("goplus", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
  }
  {
    const url = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || env.VITE_SUPABASE_URL;
    const anon = env.NEXT_PUBLIC_SUPABASE_ANON_KEY || env.SUPABASE_ANON_KEY || env.VITE_SUPABASE_ANON_KEY;
    if (!url) rec("supabase", "NOT_CONFIGURED", 0, "URL missing");
    else {
      const r = await req(`${url.replace(/\/$/, "")}/auth/v1/health`, { headers: { apikey: anon || "" } });
      rec("supabase", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
    }
  }
  {
    const key = (env.OPENAI_API_KEY || "").trim();
    if (!key) rec("openai", "NOT_CONFIGURED", 0, "OPENAI_API_KEY missing");
    else {
      const r = await req("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
      rec("openai", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
    }
  }
  {
    const key = (env.GEMINI_API_KEY || env.Gemini_API_Key || "").trim();
    if (!key) rec("gemini", "NOT_CONFIGURED", 0, "Gemini key missing");
    else {
      const r = await req(`https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`);
      rec("gemini", r.ok ? "PASS" : "FAIL", r.ms, `HTTP ${r.status}`);
    }
  }
  {
    const key = (env.NANSEN_API_KEY || "").trim();
    rec("nansen", key ? "CONFIGURED_UNTESTED" : "NOT_CONFIGURED", 0, key ? "key present" : "NANSEN_API_KEY empty");
  }
  rec("walletconnect", env.VITE_WALLETCONNECT_PROJECT_ID ? "SET" : "MISSING", 0, "project id presence");
  rec("gmgn", "KNOWLEDGE_ONLY", 0, "no runtime API in app");

  const counts = {};
  for (const row of rows) counts[row.status] = (counts[row.status] || 0) + 1;
  console.log("SUMMARY", JSON.stringify(counts));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.name : "error");
  process.exit(1);
});
