/**
 * Central intelligence layer for Hera and Alexis.
 * Configured presence is reported separately from a live successful response.
 * Providers that share an upstream are not independent confirmation.
 */
import { integrationPresence } from "../owner/integrationStatus.js";
import { appendJournal } from "../alexis/division/journal.js";

type Env = Record<string, string | undefined>;

export type ProviderHealth = {
  id: string;
  upstream: string;
  configured: boolean;
  status: "configured" | "missing" | "live" | "unavailable" | "quota" | "unchecked";
  checkedAt: string | null;
  detail: string;
};

const UPSTREAM: Record<string, string> = {
  Helius: "helius",
  "Helius (disabled for now)": "helius",
  "Shyft Solana RPC (fallback)": "shyft",
  Alchemy: "alchemy",
  Jupiter: "jupiter",
  "Raydium API v3": "raydium",
  Birdeye: "birdeye",
  "DEX Screener (public API base)": "dexscreener",
  "RugCheck (Solana risk; public endpoints work without key)": "rugcheck",
  CoinGecko: "coingecko",
  "Nansen (smart money / TGM read-only)": "nansen",
  "Nansen (disabled for now)": "nansen",
  "DefiLlama (public TVL API base)": "defillama",
  "Pyth (DouroLabs oracle gateway)": "pyth",
  "Coinalyze (funding / open interest)": "coinalyze",
  "Santiment (on-chain metrics)": "santiment",
  "Arkham (entity / address labels)": "arkham",
  GoPlus: "goplus",
  "FluxRPC Solana": "flux",
};

let lastProbe: ProviderHealth[] | null = null;
const cache = new Map<string, { at: number; value: ProviderHealth[] }>();

export function independentConfirmations(sources: Array<{ upstream: string; ok: boolean }>): number {
  return new Set(sources.filter((source) => source.ok).map((source) => source.upstream)).size;
}

export function providerPresence(env: Env): ProviderHealth[] {
  const cached = cache.get("presence");
  if (cached && Date.now() - cached.at < 15_000) return cached.value;
  const rows = integrationPresence(env)
    .filter((row) => UPSTREAM[row.service])
    .map((row) => ({
      id: row.service,
      upstream: UPSTREAM[row.service],
      configured: row.configured,
      status: row.configured ? ("configured" as const) : ("missing" as const),
      checkedAt: null,
      detail: row.configured
        ? "Credential or public default is present. Presence is not a live response."
        : "Required configuration is absent.",
    }));
  cache.set("presence", { at: Date.now(), value: rows });
  return rows;
}

export function lastProviderProbe(): ProviderHealth[] | null {
  return lastProbe;
}

async function probeOne(
  id: string,
  upstream: string,
  configured: boolean,
  url: string,
  fetchImpl: typeof fetch,
): Promise<ProviderHealth> {
  const checkedAt = new Date().toISOString();
  if (
    !configured &&
    upstream !== "dexscreener" &&
    upstream !== "rugcheck" &&
    upstream !== "raydium" &&
    upstream !== "defillama"
  ) {
    return { id, upstream, configured, status: "missing", checkedAt, detail: "Not configured. No request was treated as successful." };
  }
  try {
    const response = await fetchImpl(url, { method: "GET", signal: AbortSignal.timeout(8000) });
    if (response.status === 429) {
      appendJournal({ kind: "api_failure", simulated: true, payload: { id, status: 429 } });
      return { id, upstream, configured, status: "quota", checkedAt, detail: `HTTP 429 from ${upstream}.` };
    }
    if (!response.ok) {
      appendJournal({ kind: "api_failure", simulated: true, payload: { id, status: response.status } });
      return { id, upstream, configured, status: "unavailable", checkedAt, detail: `HTTP ${response.status} from ${upstream}.` };
    }
    return { id, upstream, configured: true, status: "live", checkedAt, detail: `HTTP ${response.status} from ${upstream}.` };
  } catch (error) {
    appendJournal({ kind: "api_failure", simulated: true, payload: { id, error: error instanceof Error ? error.name : "error" } });
    return { id, upstream, configured, status: "unavailable", checkedAt, detail: "Request failed before a verified response." };
  }
}

export async function probeProviders(env: Env, fetchImpl: typeof fetch = fetch): Promise<ProviderHealth[]> {
  const presence = providerPresence(env);
  const byUpstream = new Map(presence.map((row) => [row.upstream, row]));
  const jobs: Array<Promise<ProviderHealth>> = [];
  const add = (upstream: string, url: string) => {
    const row = byUpstream.get(upstream);
    jobs.push(probeOne(row?.id ?? upstream, upstream, row?.configured ?? false, url, fetchImpl));
  };
  add("dexscreener", "https://api.dexscreener.com/latest/dex/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  add("raydium", "https://api-v3.raydium.io/mint/price?mints=DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263");
  add("rugcheck", "https://api.rugcheck.xyz/v1/tokens/DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263/report/summary");
  {
    const cgKey = (env.COINGECKO_API_KEY || "").trim();
    const cgPro = (env.COINGECKO_API_PLAN || "").trim().toLowerCase() === "pro";
    const cgUrl = cgKey && cgPro ? "https://pro-api.coingecko.com/api/v3/ping" : "https://api.coingecko.com/api/v3/ping";
    jobs.push(
      (async () => {
        const checkedAt = new Date().toISOString();
        const headers: Record<string, string> = { accept: "application/json" };
        if (cgKey && cgPro) headers["x-cg-pro-api-key"] = cgKey;
        else if (cgKey) headers["x-cg-demo-api-key"] = cgKey;
        try {
          const res = await fetchImpl(cgUrl, { method: "GET", headers, signal: AbortSignal.timeout(8000) });
          return {
            id: "CoinGecko",
            upstream: "coingecko",
            configured: true,
            status: res.status === 429 ? ("quota" as const) : res.ok ? ("live" as const) : ("unavailable" as const),
            checkedAt,
            detail: `HTTP ${res.status} from coingecko.`,
          };
        } catch {
          return {
            id: "CoinGecko",
            upstream: "coingecko",
            configured: true,
            status: "unavailable" as const,
            checkedAt,
            detail: "Request failed before a verified response.",
          };
        }
      })(),
    );
  }
  {
    const { defillamaApiBase } = await import("../market/defillama.js");
    add("defillama", `${defillamaApiBase(env)}/v2/chains`);
  }
  if (byUpstream.get("pyth")?.configured) {
    jobs.push(
      (async () => {
        const { fetchPythPriceBrief } = await import("../market/pyth.js");
        const brief = await fetchPythPriceBrief("SOL", env, fetchImpl);
        const checkedAt = new Date().toISOString();
        if (brief.ok) {
          return {
            id: "Pyth (DouroLabs oracle gateway)",
            upstream: "pyth",
            configured: true,
            status: "live" as const,
            checkedAt,
            detail: brief.summary.slice(0, 180),
          };
        }
        return {
          id: "Pyth (DouroLabs oracle gateway)",
          upstream: "pyth",
          configured: true,
          status: "unavailable" as const,
          checkedAt,
          detail: brief.summary.slice(0, 180),
        };
      })(),
    );
  } else {
    jobs.push(
      Promise.resolve({
        id: "Pyth (DouroLabs oracle gateway)",
        upstream: "pyth",
        configured: false,
        status: "missing",
        checkedAt: new Date().toISOString(),
        detail: "PYTH_API_KEY is absent. Oracle history was not claimed.",
      }),
    );
  }
  if (byUpstream.get("coinalyze")?.configured) {
    jobs.push(
      (async () => {
        const { fetchCoinalyzeMajorsBrief } = await import("../market/coinalyze.js");
        const brief = await fetchCoinalyzeMajorsBrief(env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Coinalyze (funding / open interest)",
          upstream: "coinalyze",
          configured: true,
          status: brief.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: brief.summary.slice(0, 180),
        };
      })(),
    );
  } else {
    jobs.push(
      Promise.resolve({
        id: "Coinalyze (funding / open interest)",
        upstream: "coinalyze",
        configured: false,
        status: "missing" as const,
        checkedAt: new Date().toISOString(),
        detail: "COINALYZE_API_KEY is absent. Funding and open interest were not claimed.",
      }),
    );
  }
  if (byUpstream.get("santiment")?.configured) {
    jobs.push(
      (async () => {
        const { fetchSantimentMetricBrief } = await import("../market/santiment.js");
        const brief = await fetchSantimentMetricBrief({ asset: "BTC" }, env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Santiment (on-chain metrics)",
          upstream: "santiment",
          configured: true,
          status: brief.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: brief.summary.slice(0, 180),
        };
      })(),
    );
  } else {
    jobs.push(
      Promise.resolve({
        id: "Santiment (on-chain metrics)",
        upstream: "santiment",
        configured: false,
        status: "missing" as const,
        checkedAt: new Date().toISOString(),
        detail: "SANTIMENT_API_KEY is absent. On-chain metrics were not claimed.",
      }),
    );
  }
  if (byUpstream.get("arkham")?.configured) {
    jobs.push(
      (async () => {
        const { fetchArkhamProbeBrief } = await import("../market/arkham.js");
        const brief = await fetchArkhamProbeBrief(env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Arkham (entity / address labels)",
          upstream: "arkham",
          configured: true,
          status: brief.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: brief.summary.slice(0, 180),
        };
      })(),
    );
  } else {
    jobs.push(
      Promise.resolve({
        id: "Arkham (entity / address labels)",
        upstream: "arkham",
        configured: false,
        status: "missing" as const,
        checkedAt: new Date().toISOString(),
        detail: "ARKHAM_API_KEY is absent. Entity labels were not claimed.",
      }),
    );
  }
  if (byUpstream.get("shyft")?.configured) {
    jobs.push(
      (async () => {
        const { probeShyft } = await import("../helius/client.js");
        const probe = await probeShyft(env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Shyft Solana RPC (fallback)",
          upstream: "shyft",
          configured: probe.configured,
          status: probe.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: probe.ok ? `Shyft slot=${probe.slot}` : `Shyft ${probe.reason}`,
        };
      })(),
    );
  }
  if (byUpstream.get("flux")?.configured) {
    jobs.push(
      (async () => {
        const { probeFluxHealth } = await import("../market/fluxRpc.js");
        const probe = await probeFluxHealth(env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "FluxRPC Solana",
          upstream: "flux",
          configured: true,
          status: probe.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: probe.summary.slice(0, 180),
        };
      })(),
    );
  }
  if (byUpstream.get("birdeye")?.configured) {
    jobs.push(
      (async () => {
        const { fetchBirdeyePriceUsd } = await import("../market/birdeye.js");
        const brief = await fetchBirdeyePriceUsd("So11111111111111111111111111111111111111112", env, fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Birdeye",
          upstream: "birdeye",
          configured: true,
          status: brief.ok ? ("live" as const) : brief.freshness === "QUOTA" ? ("quota" as const) : ("unavailable" as const),
          checkedAt,
          detail: brief.summary.slice(0, 180),
        };
      })(),
    );
  }
  if (byUpstream.get("alchemy")?.configured) {
    jobs.push(
      (async () => {
        const { probeAlchemy } = await import("../alchemy/client.js");
        const probe = await probeAlchemy(env, "eth-mainnet", fetchImpl);
        const checkedAt = new Date().toISOString();
        return {
          id: "Alchemy",
          upstream: "alchemy",
          configured: true,
          status: probe.ok ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: probe.ok ? `Alchemy eth-mainnet block=${probe.blockNumber}` : `Alchemy ${probe.reason}`,
        };
      })(),
    );
  }
  if (byUpstream.get("goplus")?.configured) {
    jobs.push(
      (async () => {
        const { assessSwap } = await import("../market/buyGate.js");
        const screen = await assessSwap("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", fetchImpl, new Date(), env);
        const checkedAt = new Date().toISOString();
        return {
          id: "GoPlus",
          upstream: "goplus",
          configured: true,
          status: screen.note.includes("GoPlus") ? ("live" as const) : ("unavailable" as const),
          checkedAt,
          detail: screen.note.slice(0, 180),
        };
      })(),
    );
  }
  if (byUpstream.get("jupiter")?.configured) add("jupiter", "https://api.jup.ag/tokens/v2/search?query=SOL");
  else jobs.push(Promise.resolve({
    id: "Jupiter",
    upstream: "jupiter",
    configured: false,
    status: "missing",
    checkedAt: new Date().toISOString(),
    detail: "Jupiter key is absent. Public quote availability was not claimed.",
  }));
  lastProbe = await Promise.all(jobs);
  for (const row of presence) {
    if (!lastProbe.some((probe) => probe.upstream === row.upstream)) {
      lastProbe.push({
        ...row,
        status: row.configured ? "unchecked" : "missing",
        checkedAt: null,
        detail: row.configured
          ? "Configured. A live authenticated probe was not run in this check."
          : row.detail,
      });
    }
  }
  return lastProbe;
}
