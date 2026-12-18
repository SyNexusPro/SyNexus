/**
 * The only external tools Hera and the MCP endpoint may call.
 * Trading, signing, and pause changes are not tools.
 */
import { loadAlexusLearningBrief } from "./alexusLearning.js";
import { recallMemory, formatMemoryHits } from "./memory.js";
import { compareSolanaRoute, type RouteComparison } from "./routeCompare.js";
import { fetchVenueDeskBrief } from "./venueDesk.js";
import {
  gatewayStatusSnapshot,
  listOfficialApiDocs,
  listAdapterCatalog,
} from "../tradingGateway/registry.js";
import { buildSentinelMonitor } from "./sentinelMonitor.js";
import { buildAlchemyWalletBrief } from "../alchemy/intelligence.js";
import { isEvmAddress } from "../alchemy/client.js";
import {
  addAddressToWatchlist,
  removeAddressFromWatchlist,
  watchlistCapabilitySnapshot,
} from "../alchemy/webhooks/watchlist.js";
import { buildDexMarketBrief, searchDexPairs, fetchTrendingMetas, fetchTokenBoosts } from "../market/dexscreener.js";
import { crossVerifyTokenMarket } from "../market/crossVerify.js";
import { fetchDefiLlamaProtocolBrief } from "../market/defillama.js";
import { fetchPythMajorsBrief, fetchPythPriceBrief } from "../market/pyth.js";
import { fetchCoinalyzeAssetBrief, fetchCoinalyzeMajorsBrief } from "../market/coinalyze.js";
import { fetchSantimentMetricBrief } from "../market/santiment.js";
import { fetchArkhamAddressBrief, fetchArkhamSearchBrief } from "../market/arkham.js";
import { parseSolanaMint } from "./solanaMint.js";
import { investigateSyNexus } from "./systemAwareness.js";
import { listOwnerJobs } from "../heraDeveloper/ownerJobs.js";
import { listDeveloperProposals } from "../heraDeveloper/store.js";
import { heraAlexisOversightText } from "../alexis/division/oversight.js";
import { buildAlexisBriefing } from "../alexis/intelligence.js";

export type ToolText = { ok: true; text: string } | { ok: false; error: "tool_not_approved" | "bad_arguments" };

export type ApprovedRunners = {
  venueDesk: () => Promise<string>;
  alexusLearning: () => Promise<string>;
  routeCompare: (mint: string) => Promise<RouteComparison>;
  memorySearch: (query: string) => Promise<string>;
  gatewayStatus: () => Promise<string>;
  sentinelStatus: () => Promise<string>;
  alchemyIntel: (address: string, question?: string) => Promise<string>;
  alchemyWatchlist: (args: {
    action: "add" | "remove" | "status";
    address?: string;
    network?: string;
  }) => Promise<string>;
  dexscreenerMarket: (args: {
    address?: string;
    chainId?: string;
    query?: string;
    mode?: "token" | "search" | "boosts" | "trending";
  }) => Promise<string>;
  marketCrossVerify: (args: { address: string; chainId?: string }) => Promise<string>;
  defillamaTvl: (query: string) => Promise<string>;
  pythPrice: (query: string) => Promise<string>;
  coinalyzeDerivatives: (query: string) => Promise<string>;
  santimentOnchain: (args: { asset?: string; metric?: string }) => Promise<string>;
  arkhamIntel: (args: { address?: string; query?: string; chain?: string }) => Promise<string>;
  alexisOversight: () => Promise<string>;
  developerStatus: () => Promise<string>;
  systemInvestigation: (query: string) => Promise<string>;
};

const APPROVED = [
  { name: "venue_desk", description: "Read public last prices from major venues. No orders." },
  { name: "alexus_learning", description: "Watch over Alexus — status and paper lessons. Not a trade or unpause." },
  { name: "route_compare", description: "Compare a Jupiter round-trip quote with the GMGN fee schedule. Quote only." },
  { name: "memory_search", description: "Retrieve previous Hera research and stored trade-pattern notes." },
  {
    name: "gateway_status",
    description:
      "Read-only Titan AI Trading Gateway status: supported venues, docs links, simulate-first posture. Never trades.",
  },
  {
    name: "sentinel_status",
    description:
      "Read-only Sentinel lane health (Aegis/Pulse/Leviathan/Cipher/Helix). LIVE vs UNAVAILABLE. Never trades.",
  },
  {
    name: "alchemy_intel",
    description:
      "Read-only Alchemy multi-chain wallet/token intel (ETH/Base/Polygon/BNB/Avalanche/Arbitrum + BTC/BCH). Solana reads use the fallback RPC chain (Shyft first; Helius disabled for now). Testnets labeled. Never trades. No Optimism.",
  },
  {
    name: "alchemy_watchlist",
    description:
      "Add/remove public EVM addresses on Alchemy Address Activity webhooks (Hera/Alexis monitoring). Read-only alerts. Never trades.",
  },
  {
    name: "dexscreener_market",
    description:
      "Read-only Dex Screener market intel: token price/liquidity/mcap/volume/buys-sells, pair search, paid boosts, trending metas. Solana primary; multichain supported. Never trades.",
  },
  {
    name: "market_cross_verify",
    description:
      "Read-only cross-provider Solana intel: DexScreener + Birdeye + RugCheck + DefiLlama + Flux/Alchemy when keyed (Helius and Nansen disabled for now). Never clearance. Never trades.",
  },
  {
    name: "defillama_tvl",
    description:
      "Read-only DefiLlama TVL for a chain or protocol (Solana-primary). Macro context only — not token safety and never trades.",
  },
  {
    name: "pyth_price",
    description:
      "Read-only Pyth oracle price history for majors (BTC/ETH/SOL) via the configured DouroLabs gateway. Not an order and never trades.",
  },
  {
    name: "coinalyze_derivatives",
    description:
      "Read-only Coinalyze funding rate and open interest for BTC/ETH/SOL perpetuals. Derivatives context only — never a buy/sell signal and never trades.",
  },
  {
    name: "santiment_onchain",
    description:
      "Read-only Santiment on-chain metrics (e.g. daily active addresses) for bitcoin/ethereum/solana. Context only — never a trade signal.",
  },
  {
    name: "arkham_intel",
    description:
      "Read-only Arkham entity/address/token attribution and search. Labels and entity links only — never a clearance and never trades.",
  },
  {
    name: "alexis_oversight",
    description:
      "Read-only Alexis operational intelligence for Hera: monitoring, detections, risk, paper performance, and API state from recorded system data. Never trades.",
  },
  {
    name: "developer_status",
    description:
      "Read-only Hera Developer status: owner development jobs and change proposals awaiting approval. Approval never deploys; protected paths stay blocked. Never trades.",
  },
  {
    name: "system_investigation",
    description:
      "Read-only self-diagnosis of the running SyNexus system: branch, integrations present/missing, agents, open assignments, remembered owner decisions. No secrets, no changes, never trades.",
  },
] as const;

export type ApprovedToolName = (typeof APPROVED)[number]["name"];

const REFUSED = /^(swap|trade|order|unpause|sign|resume|arm)$/i;

export function listApprovedTools(): { name: ApprovedToolName; description: string }[] {
  return APPROVED.map((tool) => ({ name: tool.name, description: tool.description }));
}

export function defaultRunners(env: Record<string, string | undefined>): ApprovedRunners {
  return {
    venueDesk: () => fetchVenueDeskBrief(),
    alexusLearning: () => loadAlexusLearningBrief(env),
    routeCompare: (mint) => compareSolanaRoute(mint, env),
    memorySearch: async (query) => formatMemoryHits(await recallMemory(env, query)),
    gatewayStatus: async () => {
      const status = gatewayStatusSnapshot(env);
      const catalog = listAdapterCatalog();
      const docs = listOfficialApiDocs();
      const lines = [
        `Gateway: ${status.name}`,
        `Pantheon includes gateway + Alexis (no separate bot fee). Live execution: ${status.liveEnabled ? "on" : "OFF (hard lockdown)"}.`,
        status.liveEnvRequested
          ? "Env TITAN_GATEWAY_LIVE_ENABLED is set but Olympus hard-off still forbids real fills."
          : "Live env flag is not set.",
        status.liveBlockedReason || "Simulated/paper trading only.",
        status.feeDisclosure,
        "Venues:",
        ...catalog.map(
          (v) =>
            `- ${v.name} (${v.id}): ${v.networks.join("/")} · ${v.authModel}` +
            (v.authLimitation ? ` · LIMIT: ${v.authLimitation}` : "") +
            (v.armed ? " · owner-armed" : " · unarmed"),
        ),
        "Official docs:",
        ...docs.map((d) => `- ${d.name}: ${d.docsUrl}`),
        "Wallet connect alone is never trade permission. Simulate-first. Never request seeds or private keys.",
      ];
      return lines.join("\n");
    },
    sentinelStatus: async () => {
      const snap = await buildSentinelMonitor(env);
      return [
        `Sentinel monitor @ ${snap.at}`,
        ...snap.lanes.map((l) => `- ${l.name} [${l.status}] ${l.detail}`),
        snap.note,
      ].join("\n");
    },
    alchemyIntel: async (address, question) => {
      const brief = await buildAlchemyWalletBrief({ address, question, env });
      return brief.summary;
    },
    alchemyWatchlist: async (args) => {
      if (args.action === "status") {
        return JSON.stringify(watchlistCapabilitySnapshot(env));
      }
      if (!args.address || !isEvmAddress(args.address)) {
        return "bad_arguments: EVM address required";
      }
      if (args.action === "remove") {
        const result = await removeAddressFromWatchlist({
          env,
          address: args.address,
          network: args.network,
        });
        return JSON.stringify(result);
      }
      const result = await addAddressToWatchlist({
        env,
        address: args.address,
        network: args.network,
        source: "hera",
      });
      return JSON.stringify(result);
    },
    alexisOversight: async () => {
      const briefing = await buildAlexisBriefing({ question: "Alexis operational status", env });
      return `${heraAlexisOversightText(env)} ${briefing.heraLiaison} Risk: ${briefing.riskSummary}. Simulation only.`;
    },
    developerStatus: async () => {
      const { halted, jobs } = listOwnerJobs();
      const open = jobs.filter((job) => !["completed", "cancelled", "failed"].includes(job.status));
      const proposals = await listDeveloperProposals(env).catch(() => null);
      const pending = (proposals ?? []).filter((proposal) => proposal.status === "proposed");
      return [
        `Hera Developer status: emergency stop ${halted ? "ACTIVE" : "off"}.`,
        open.length
          ? `Open jobs: ${open.slice(0, 8).map((job) => `${job.kind}=${job.status}`).join(", ")}.`
          : "No open development jobs.",
        proposals
          ? `Change proposals: ${proposals.length} total, ${pending.length} awaiting owner approval${pending.length ? `: ${pending.slice(0, 5).map((proposal) => proposal.title).join("; ")}` : ""}.`
          : "Change proposals: UNAVAILABLE (store not reachable). Do not invent proposals.",
        "She may diagnose, propose, and prepare work in a protected worktree. Merging, deploying, deleting, security changes, and live trading stay owner-gated or blocked.",
      ].join(" ");
    },
    systemInvestigation: async (query) => investigateSyNexus(query || "system health", env),
    defillamaTvl: async (query) => {
      const q = (query || "solana").trim() || "solana";
      const brief = await fetchDefiLlamaProtocolBrief(q, env);
      return brief.summary;
    },
    pythPrice: async (query) => {
      const q = (query || "").trim();
      if (!q || /^(majors?|all|btc.?eth.?sol)$/i.test(q)) {
        return fetchPythMajorsBrief(env);
      }
      return (await fetchPythPriceBrief(q, env)).summary;
    },
    coinalyzeDerivatives: async (query) => {
      const q = (query || "majors").trim() || "majors";
      if (/^(majors?|all|btc.?eth.?sol)$/i.test(q)) {
        return (await fetchCoinalyzeMajorsBrief(env)).summary;
      }
      return fetchCoinalyzeAssetBrief(q, env);
    },
    santimentOnchain: async (args) => {
      const brief = await fetchSantimentMetricBrief(
        {
          asset: args.asset || "bitcoin",
          metric: args.metric || "daily_active_addresses",
        },
        env,
      );
      return brief.summary;
    },
    arkhamIntel: async (args) => {
      const address = (args.address || "").trim();
      const query = (args.query || "").trim();
      if (address) {
        return (await fetchArkhamAddressBrief(address, env, fetch, args.chain)).summary;
      }
      if (query) {
        return (await fetchArkhamSearchBrief(query, env)).summary;
      }
      return "bad_arguments: address or query required";
    },
    marketCrossVerify: async (args) => {
      const address = (args.address || "").trim();
      if (!address) return "bad_arguments: address required";
      const cross = await crossVerifyTokenMarket({
        address,
        chainId: args.chainId || "solana",
        env,
      });
      return cross.summary;
    },
    dexscreenerMarket: async (args) => {
      const mode = args.mode || (args.address ? "token" : args.query ? "search" : "trending");
      if (mode === "boosts") {
        const [latest, top] = await Promise.all([
          fetchTokenBoosts("latest", fetch, env),
          fetchTokenBoosts("top", fetch, env),
        ]);
        const solLatest = latest.filter((b) => (b.chainId || "").toLowerCase() === "solana").slice(0, 8);
        const solTop = top.filter((b) => (b.chainId || "").toLowerCase() === "solana").slice(0, 8);
        return [
          "[LIVE] DexScreener paid boosts (Solana primary). Marketing signal only — not quality.",
          `latest=${solLatest.map((b) => `${b.tokenAddress}:${b.amount ?? b.totalAmount ?? "?"}`).join(",") || "none"}`,
          `top=${solTop.map((b) => `${b.tokenAddress}:${b.amount ?? b.totalAmount ?? "?"}`).join(",") || "none"}`,
          "No live trading.",
        ].join(" ");
      }
      if (mode === "trending") {
        const metas = await fetchTrendingMetas(fetch, env);
        if (!metas.length) return "DexScreener trending metas: UNAVAILABLE. Do not invent categories.";
        return [
          "[LIVE] DexScreener trending market categories:",
          ...metas.slice(0, 10).map(
            (m, i) =>
              `${i + 1}. ${m.name || m.slug || "meta"} tokens=${m.tokenCount ?? "?"} mcap=${m.marketCap ?? "?"} vol=${m.volume ?? "?"}`,
          ),
          "Snapshot only. No live trading.",
        ].join("\n");
      }
      if (mode === "search") {
        const q = (args.query || "").trim();
        if (q.length < 2) return "bad_arguments: query required";
        const pairs = await searchDexPairs(q, fetch, env);
        const sol = pairs.filter((p) => (p.chainId || "").toLowerCase() === "solana").slice(0, 8);
        if (!sol.length) return `DexScreener search: no Solana pairs for q=${q}. Do not invent.`;
        return [
          `[LIVE] DexScreener pair discovery for q=${q} (Solana first):`,
          ...sol.map(
            (p) =>
              `${p.baseToken?.symbol || "?"} ${p.baseToken?.address || "?"} price=${p.priceUsd ?? "n/a"} liq=${p.liquidity?.usd ?? "n/a"} vol24h=${p.volume?.h24 ?? "n/a"}`,
          ),
          "No live trading.",
        ].join("\n");
      }
      const address = (args.address || "").trim();
      const mint = parseSolanaMint(address) || (isEvmAddress(address) ? address : null);
      if (!mint && !address) return "bad_arguments: address or query required";
      const brief = await buildDexMarketBrief({
        address: mint || address,
        chainId: args.chainId || (isEvmAddress(address) ? "ethereum" : "solana"),
        env,
      });
      return brief.summary;
    },
  };
}

export async function callApprovedTool(
  name: string,
  args: unknown,
  runners: ApprovedRunners,
): Promise<ToolText> {
  if (REFUSED.test(name) || !APPROVED.some((tool) => tool.name === name)) {
    return { ok: false, error: "tool_not_approved" };
  }
  const record = args && typeof args === "object" ? args as Record<string, unknown> : {};
  if (name === "venue_desk") return { ok: true, text: await runners.venueDesk() };
  if (name === "alexus_learning") return { ok: true, text: await runners.alexusLearning() };
  if (name === "gateway_status") return { ok: true, text: await runners.gatewayStatus() };
  if (name === "sentinel_status") return { ok: true, text: await runners.sentinelStatus() };
  if (name === "memory_search") {
    const query = typeof record.query === "string" ? record.query.trim() : "";
    if (query.length < 3) return { ok: false, error: "bad_arguments" };
    return { ok: true, text: await runners.memorySearch(query) };
  }
  if (name === "alchemy_intel") {
    const address = typeof record.address === "string" ? record.address.trim() : "";
    const question = typeof record.question === "string" ? record.question.trim() : undefined;
    if (!isEvmAddress(address)) return { ok: false, error: "bad_arguments" };
    return { ok: true, text: await runners.alchemyIntel(address, question) };
  }
  if (name === "alchemy_watchlist") {
    const actionRaw = typeof record.action === "string" ? record.action.trim().toLowerCase() : "status";
    const action =
      actionRaw === "add" || actionRaw === "remove" || actionRaw === "status" ? actionRaw : "status";
    const address = typeof record.address === "string" ? record.address.trim() : undefined;
    const network = typeof record.network === "string" ? record.network.trim() : undefined;
    if ((action === "add" || action === "remove") && (!address || !isEvmAddress(address))) {
      return { ok: false, error: "bad_arguments" };
    }
    return { ok: true, text: await runners.alchemyWatchlist({ action, address, network }) };
  }
  if (name === "alexis_oversight") return { ok: true, text: await runners.alexisOversight() };
  if (name === "developer_status") return { ok: true, text: await runners.developerStatus() };
  if (name === "system_investigation") {
    const query =
      (typeof record.query === "string" && record.query.trim()) ||
      (typeof record.question === "string" && record.question.trim()) ||
      "system health";
    return { ok: true, text: await runners.systemInvestigation(query) };
  }
  if (name === "market_cross_verify") {
    const address = typeof record.address === "string" ? record.address.trim() : "";
    const chainId = typeof record.chainId === "string" ? record.chainId.trim() : undefined;
    if (!address) return { ok: false, error: "bad_arguments" };
    return { ok: true, text: await runners.marketCrossVerify({ address, chainId }) };
  }
  if (name === "defillama_tvl") {
    const query =
      (typeof record.query === "string" && record.query.trim()) ||
      (typeof record.name === "string" && record.name.trim()) ||
      (typeof record.symbol === "string" && record.symbol.trim()) ||
      "solana";
    return { ok: true, text: await runners.defillamaTvl(query) };
  }
  if (name === "pyth_price") {
    const query =
      (typeof record.query === "string" && record.query.trim()) ||
      (typeof record.symbol === "string" && record.symbol.trim()) ||
      (typeof record.asset === "string" && record.asset.trim()) ||
      "majors";
    return { ok: true, text: await runners.pythPrice(query) };
  }
  if (name === "coinalyze_derivatives") {
    const query =
      (typeof record.query === "string" && record.query.trim()) ||
      (typeof record.symbol === "string" && record.symbol.trim()) ||
      (typeof record.asset === "string" && record.asset.trim()) ||
      "majors";
    return { ok: true, text: await runners.coinalyzeDerivatives(query) };
  }
  if (name === "santiment_onchain") {
    const asset =
      (typeof record.asset === "string" && record.asset.trim()) ||
      (typeof record.slug === "string" && record.slug.trim()) ||
      (typeof record.query === "string" && record.query.trim()) ||
      "bitcoin";
    const metric =
      (typeof record.metric === "string" && record.metric.trim()) || "daily_active_addresses";
    return { ok: true, text: await runners.santimentOnchain({ asset, metric }) };
  }
  if (name === "arkham_intel") {
    const address = typeof record.address === "string" ? record.address.trim() : undefined;
    const query =
      (typeof record.query === "string" && record.query.trim()) ||
      (typeof record.entity === "string" && record.entity.trim()) ||
      undefined;
    const chain = typeof record.chain === "string" ? record.chain.trim() : undefined;
    if (!address && !query) return { ok: false, error: "bad_arguments" };
    return { ok: true, text: await runners.arkhamIntel({ address, query, chain }) };
  }
  if (name === "dexscreener_market") {
    const modeRaw = typeof record.mode === "string" ? record.mode.trim().toLowerCase() : "";
    const mode =
      modeRaw === "token" || modeRaw === "search" || modeRaw === "boosts" || modeRaw === "trending"
        ? modeRaw
        : undefined;
    const address = typeof record.address === "string" ? record.address.trim() : undefined;
    const chainId = typeof record.chainId === "string" ? record.chainId.trim() : undefined;
    const query = typeof record.query === "string" ? record.query.trim() : undefined;
    if (!mode && !address && !query) return { ok: false, error: "bad_arguments" };
    return {
      ok: true,
      text: await runners.dexscreenerMarket({ address, chainId, query, mode }),
    };
  }
  const mint = typeof record.mint === "string" ? record.mint.trim() : "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { ok: false, error: "bad_arguments" };
  const route = await runners.routeCompare(mint);
  return { ok: true, text: route.note };
}
