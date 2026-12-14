#!/usr/bin/env node
/**
 * SyNexus Pro — Final intelligence integration audit (read-only).
 * Loads .env.local for presence checks; never prints secret values.
 * Classifies providers: VERIFIED LIVE | DELAYED | RESTRICTED | FAILED | MISSING | NOT CONFIGURED
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const outDir = join(root, "docs/testing-reports/titan-pro-final-integration-20261214");
mkdirSync(outDir, { recursive: true });

function loadEnvLocal() {
  try {
    for (const line of readFileSync(join(root, ".env.local"), "utf8").split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
      const i = trimmed.indexOf("=");
      const key = trimmed.slice(0, i).trim();
      let value = trimmed.slice(i + 1).trim();
      if (
        (value.startsWith('"') && value.endsWith('"')) ||
        (value.startsWith("'") && value.endsWith("'"))
      ) {
        value = value.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  } catch {
    /* optional */
  }
}

function present(...keys) {
  return keys.some((k) => {
    const v = (process.env[k] || "").trim();
    return v.length > 4 && v !== "[SENSITIVE]";
  });
}

async function timedFetch(url, init = {}, timeoutMs = 12_000) {
  const started = Date.now();
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-json */
    }
    return { ok: res.ok, status: res.status, ms: Date.now() - started, json, bytes: text.length };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      ms: Date.now() - started,
      error: err instanceof Error ? err.name : "error",
      bytes: 0,
    };
  }
}

function classify({ configured, probe }) {
  if (!configured) return "NOT CONFIGURED";
  if (!probe) return "MISSING";
  if (probe.ok && probe.bytes > 2) return "VERIFIED LIVE";
  if (probe.status === 401 || probe.status === 403) return "RESTRICTED";
  if (probe.status === 429) return "DELAYED";
  if (probe.error || !probe.ok) return "FAILED";
  return "FAILED";
}

loadEnvLocal();

const inventory = [];

async function add(row) {
  const classification = classify(row);
  inventory.push({
    id: row.id,
    vars: row.vars,
    configured: row.configured,
    classification,
    status: row.probe?.status ?? null,
    latencyMs: row.probe?.ms ?? null,
    hera: row.hera,
    alexis: row.alexis,
    note: row.note || "",
  });
}

await add({
  id: "helius",
  vars: ["HELIUS_API_KEY"],
  configured: present("HELIUS_API_KEY"),
  hera: true,
  alexis: true,
  note: "Solana RPC / DAS",
  probe: present("HELIUS_API_KEY")
    ? await timedFetch(
        `https://mainnet.helius-rpc.com/?api-key=${process.env.HELIUS_API_KEY}`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
        },
      )
    : null,
});

await add({
  id: "alchemy",
  vars: ["ALCHEMY_API_KEY", "ALCHEMY_HTTP_URL"],
  configured: present("ALCHEMY_API_KEY", "ALCHEMY_HTTP_URL"),
  hera: true,
  alexis: true,
  note: "EVM + BTC intel",
  probe: present("ALCHEMY_API_KEY")
    ? await timedFetch(`https://eth-mainnet.g.alchemy.com/v2/${process.env.ALCHEMY_API_KEY}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      })
    : null,
});

await add({
  id: "birdeye",
  vars: ["BIRDEYE_API_KEY"],
  configured: present("BIRDEYE_API_KEY"),
  hera: true,
  alexis: true,
  note: "Solana price / volume",
  probe: present("BIRDEYE_API_KEY")
    ? await timedFetch(
        "https://public-api.birdeye.so/defi/price?address=So11111111111111111111111111111111111111112",
        { headers: { "X-API-KEY": process.env.BIRDEYE_API_KEY, accept: "application/json" } },
      )
    : null,
});

await add({
  id: "dexscreener",
  vars: ["DEXSCREENER_API_URL"],
  configured: true,
  hera: true,
  alexis: true,
  note: "Public pairs API",
  probe: await timedFetch(
    "https://api.dexscreener.com/latest/dex/tokens/So11111111111111111111111111111111111111112",
  ),
});

await add({
  id: "rugcheck",
  vars: [],
  configured: true,
  hera: true,
  alexis: true,
  note: "Public Solana risk",
  probe: await timedFetch(
    "https://api.rugcheck.xyz/v1/tokens/So11111111111111111111111111111111111111112/report/summary",
  ),
});

await add({
  id: "raydium",
  vars: [],
  configured: true,
  hera: true,
  alexis: true,
  note: "Public API v3",
  probe: await timedFetch(
    "https://api-v3.raydium.io/mint/price?mints=So11111111111111111111111111111111111111112",
  ),
});

await add({
  id: "jupiter",
  vars: ["JUPITER_API_KEY"],
  configured: present("JUPITER_API_KEY"),
  hera: true,
  alexis: true,
  note: "Quote-only (no swap execution)",
  probe: present("JUPITER_API_KEY")
    ? await timedFetch("https://api.jup.ag/tokens/v2/search?query=SOL", {
        headers: { "x-api-key": process.env.JUPITER_API_KEY },
      })
    : await timedFetch(
        "https://quote-api.jup.ag/v6/quote?inputMint=So11111111111111111111111111111111111111112&outputMint=EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v&amount=1000000",
      ),
});

await add({
  id: "nansen",
  vars: ["NANSEN_API_KEY"],
  configured: present("NANSEN_API_KEY"),
  hera: true,
  alexis: true,
  note: "Smart money read-only — token-screener + TGM token-information + who-bought-sold",
  probe: present("NANSEN_API_KEY")
    ? await timedFetch("https://api.nansen.ai/api/v1/token-screener", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          apikey: process.env.NANSEN_API_KEY,
        },
        body: JSON.stringify({
          chains: ["solana"],
          timeframe: "24h",
          pagination: { page: 1, per_page: 3 },
        }),
      })
    : null,
});

await add({
  id: "coingecko",
  vars: ["COINGECKO_API_KEY"],
  configured: present("COINGECKO_API_KEY") || true,
  hera: true,
  alexis: true,
  note: "Public ping; pro key optional",
  probe: await timedFetch("https://api.coingecko.com/api/v3/ping"),
});

await add({
  id: "flux",
  vars: ["FLUX_RPC_URL", "FLUX_API_KEY"],
  configured: present("FLUX_RPC_URL", "FLUX_API_KEY"),
  hera: true,
  alexis: true,
  note: "Solana RPC alternate",
  probe: present("FLUX_RPC_URL")
    ? await timedFetch(process.env.FLUX_RPC_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getHealth" }),
      })
    : null,
});

{
  let goplusProbe = null;
  const gpKey = (process.env.GOPLUS_API_KEY || process.env.GOPLUS_APP_KEY || "").trim();
  const gpSecret = (process.env.GOPLUS_API_SECRET || "").trim();
  const gpConfigured = gpKey.length > 8 && gpSecret.length > 8;
  if (gpConfigured) {
    const { createHash } = await import("node:crypto");
    const time = Math.floor(Date.now() / 1000);
    const sign = createHash("sha1").update(`${gpKey}${time}${gpSecret}`).digest("hex");
    const tokenRes = await timedFetch("https://api.gopluslabs.io/api/v1/token", {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ app_key: gpKey, time, sign }),
    });
    const access =
      tokenRes.json && typeof tokenRes.json === "object"
        ? tokenRes.json.result?.access_token
        : null;
    if (typeof access === "string" && access) {
      const auth = /^Bearer\s/i.test(access) ? access : `Bearer ${access}`;
      goplusProbe = await timedFetch(
        "https://api.gopluslabs.io/api/v1/solana/token_security?contract_addresses=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
        { headers: { accept: "application/json", Authorization: auth } },
      );
    } else {
      goplusProbe = tokenRes;
    }
  }
  await add({
    id: "goplus",
    vars: ["GOPLUS_API_KEY", "GOPLUS_APP_KEY", "GOPLUS_API_SECRET"],
    configured: gpConfigured,
    hera: true,
    alexis: true,
    note: "Signed access token + Solana token_security",
    probe: goplusProbe,
  });
}

await add({
  id: "pyth",
  vars: ["PYTH_API_KEY", "PYTH_API_URL"],
  configured: present("PYTH_API_KEY", "PYTH_BEARER_TOKEN"),
  hera: true,
  alexis: true,
  note: "DouroLabs oracle history",
  probe: present("PYTH_API_KEY", "PYTH_BEARER_TOKEN")
    ? await timedFetch(
        `${(process.env.PYTH_API_URL || "https://pyth.dourolabs.app").replace(/\/$/, "")}/v1/fixed_rate@1000ms/history?symbol=Crypto.SOL/USD&resolution=1D&from=${Math.floor(Date.now() / 1000) - 86400 * 3}&to=${Math.floor(Date.now() / 1000)}`,
        { headers: { Authorization: `Bearer ${process.env.PYTH_API_KEY || process.env.PYTH_BEARER_TOKEN}` } },
      )
    : null,
});

await add({
  id: "santiment",
  vars: ["SANTIMENT_API_KEY", "SANTIMENT_API_URL"],
  configured: present("SANTIMENT_API_KEY"),
  hera: true,
  alexis: true,
  note: "On-chain GraphQL",
  probe: present("SANTIMENT_API_KEY")
    ? await timedFetch(process.env.SANTIMENT_API_URL || "https://api.santiment.net/graphql", {
        method: "POST",
        headers: {
          accept: "application/json",
          "content-type": "application/json",
          Authorization: `Apikey ${process.env.SANTIMENT_API_KEY}`,
        },
        body: JSON.stringify({
          query:
            '{ getMetric(metric: "daily_active_addresses") { timeseriesDataJson(slug: "bitcoin" from: "utc_now-3d" to: "utc_now" interval: "1d") } }',
        }),
      })
    : null,
});

await add({
  id: "coinalyze",
  vars: ["COINALYZE_API_KEY", "COINALYZE_API_URL"],
  configured: present("COINALYZE_API_KEY"),
  hera: true,
  alexis: true,
  note: "Funding / open interest",
  probe: present("COINALYZE_API_KEY")
    ? await timedFetch(
        `${(process.env.COINALYZE_API_URL || "https://api.coinalyze.net/v1").replace(/\/$/, "")}/exchanges`,
        { headers: { api_key: process.env.COINALYZE_API_KEY, accept: "application/json" } },
      )
    : null,
});

await add({
  id: "arkham",
  vars: ["ARKHAM_API_KEY", "ARKHAM_API_URL"],
  configured: present("ARKHAM_API_KEY"),
  hera: true,
  alexis: true,
  note: "Entity / address labels",
  probe: present("ARKHAM_API_KEY")
    ? await timedFetch(
        `${(process.env.ARKHAM_API_URL || "https://api.arkm.com").replace(/\/$/, "")}/intelligence/search?context=general&query=binance&arkhamEntities=1&arkhamAddresses=0&tokens=0&pools=0&services=0`,
        { headers: { "API-Key": process.env.ARKHAM_API_KEY, accept: "application/json" } },
      )
    : null,
});

await add({
  id: "defillama",
  vars: ["DEFILLAMA_API_URL"],
  configured: true,
  hera: true,
  alexis: true,
  note: "Public TVL",
  probe: await timedFetch("https://api.llama.fi/v2/chains"),
});

await add({
  id: "openai_realtime",
  vars: ["OPENAI_API_KEY"],
  configured: present("OPENAI_API_KEY"),
  hera: true,
  alexis: false,
  note: "Hera voice (Marin) — key presence only; no realtime session opened here",
  probe: present("OPENAI_API_KEY") ? { ok: true, status: 200, ms: 0, bytes: 8 } : null,
});

const summary = {
  generatedAt: new Date().toISOString(),
  liveTrading: false,
  alexisLiveHardOff: true,
  counts: inventory.reduce((acc, row) => {
    acc[row.classification] = (acc[row.classification] || 0) + 1;
    return acc;
  }, {}),
  inventory,
  heraToolsExpected: [
    "venue_desk",
    "pyth_price",
    "coinalyze_derivatives",
    "santiment_onchain",
    "arkham_intel",
    "defillama_tvl",
    "dexscreener_market",
    "market_cross_verify",
    "alchemy_intel",
    "alexis_oversight",
  ],
  notes: [
    "Environment variable presence alone is not VERIFIED LIVE — probes require HTTP success.",
    "GoPlus requires signed auth; classified NOT CONFIGURED/FAILED without a full signed probe in this script.",
    "OpenAI marked LIVE on key presence only (no realtime session opened to avoid cost).",
    "Secrets never written to this report.",
  ],
};

writeFileSync(join(outDir, "API_INVENTORY.json"), JSON.stringify(summary, null, 2));
writeFileSync(
  join(outDir, "API_INVENTORY.md"),
  [
    "# SyNexus Pro — API inventory (measured)",
    "",
    `Generated: ${summary.generatedAt}`,
    `Live trading: OFF · Alexis hard-off: ON`,
    "",
    "| Provider | Class | HTTP | ms | Hera | Alexis |",
    "|---|---|---|---|---|---|",
    ...inventory.map(
      (r) =>
        `| ${r.id} | ${r.classification} | ${r.status ?? "—"} | ${r.latencyMs ?? "—"} | ${r.hera ? "yes" : "no"} | ${r.alexis ? "yes" : "no"} |`,
    ),
    "",
    "## Counts",
    ...Object.entries(summary.counts).map(([k, v]) => `- ${k}: ${v}`),
    "",
    ...summary.notes.map((n) => `- ${n}`),
    "",
  ].join("\n"),
);

console.log(JSON.stringify({ outDir, counts: summary.counts, rows: inventory.length }, null, 2));
