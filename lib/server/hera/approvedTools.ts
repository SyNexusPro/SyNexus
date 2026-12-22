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
import { canonicalSolanaMint } from "../../../src/lib/token/canonicalTokens.js";
import {
  buildDeploymentStatusReport,
  buildOwnerDiagnosticsReport,
  investigateSyNexus,
} from "./systemAwareness.js";
import { createOwnerJob, listOwnerJobsSynced } from "../heraDeveloper/ownerJobs.js";
import { listDeveloperProposals } from "../heraDeveloper/store.js";
import { heraAlexisOversightText } from "../alexis/division/oversight.js";
import { buildAlexisBriefing } from "../alexis/intelligence.js";
import { collectOwnerBrief } from "../owner/briefCollect.js";
import { readOwnerInstructions, saveOwnerInstruction } from "../owner/heraDirect.js";
import { fetchCryptoHeadlines, formatCryptoHeadlines } from "../market/cryptoNewsFeed.js";

export type ToolText =
  | { ok: true; text: string }
  | { ok: false; error: "tool_not_approved" | "bad_arguments" | "owner_only_tool" };

export type ToolAuthContext = {
  owner?: boolean;
  userId?: string | null;
};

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
  synscanCheck?: (args: { address?: string; query?: string; chainId?: string }) => Promise<string>;
  wireNews?: (args: { category?: string; limit?: number }) => Promise<string>;
  ownerBrief?: () => Promise<string>;
  ownerDiagnostics?: (userId?: string | null) => Promise<string>;
  ownerDeploymentStatus?: () => Promise<string>;
  ownerDevTask?: (args: { action?: string; command?: string }, userId?: string | null) => Promise<string>;
  ownerInstructions?: (args: { action?: string; instruction?: string }, userId?: string | null) => Promise<string>;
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
      "Owner-only read-only self-diagnosis of the running SyNexus system: product interior map, branch, integrations present/missing, agents, open assignments, remembered owner decisions. No secrets, no changes, never trades. Improvements stay approval-gated.",
  },
  {
    name: "synscan_check",
    description:
      "Read-only SynScan token safety & cross-provider market check (DexScreener + Birdeye + RugCheck + DefiLlama + Sentinel status). Advisory only. Never trades.",
  },
  {
    name: "wire_news",
    description:
      "Read-only The Wire live crypto, macro, world, and security news headlines with publisher attribution. Never trades.",
  },
  {
    name: "owner_brief",
    description:
      "Owner-only live Supabase executive briefing: accounts, active subscriptions, swaps, revenue, security events, and daily digests.",
  },
  {
    name: "owner_diagnostics",
    description:
      "Owner-only full system diagnostics: Supabase DB health, integration status, Alexis paper lockdown, deployment status, open jobs, proposals, and active problems.",
  },
  {
    name: "owner_deployment_status",
    description:
      "Owner-only deployment and runtime status: git branch/SHA, Vercel runtime, live production API health, and companion OTA version. Never deploys.",
  },
  {
    name: "owner_dev_task",
    description:
      "Owner-only development task manager: list open jobs/proposals or initiate an authorized development/diagnostic task. Destructive, production deploy, migration, security, and financial actions remain strictly approval-gated; live trading is hard-blocked.",
  },
  {
    name: "owner_instructions",
    description:
      "Owner-only synchronized executive instructions stored in Supabase across phone and computer, strictly isolated from customer data.",
  },
] as const;

export type ApprovedToolName = (typeof APPROVED)[number]["name"];

export const OWNER_ONLY_TOOLS = new Set<string>([
  "alexis_oversight",
  "developer_status",
  "system_investigation",
  "owner_brief",
  "owner_diagnostics",
  "owner_deployment_status",
  "owner_dev_task",
  "owner_instructions",
]);

export function isOwnerOnlyTool(name: string, args?: unknown): boolean {
  if (OWNER_ONLY_TOOLS.has(name)) return true;
  if (name === "alchemy_watchlist") {
    const rec = args && typeof args === "object" ? (args as Record<string, unknown>) : {};
    const action = typeof rec.action === "string" ? rec.action.trim().toLowerCase() : "status";
    if (action === "add" || action === "remove") return true;
  }
  return false;
}

const REFUSED = /^(swap|trade|order|unpause|sign|resume|arm)$/i;

export function listApprovedTools(options?: { includeOwner?: boolean }): { name: ApprovedToolName; description: string }[] {
  const includeOwner = options?.includeOwner === true;
  return APPROVED
    .filter((tool) => includeOwner || !OWNER_ONLY_TOOLS.has(tool.name))
    .map((tool) => ({ name: tool.name, description: tool.description }));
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
      const { halted, jobs } = await listOwnerJobsSynced(env);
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
    synscanCheck: async (args) => {
      const rawAddress = (args.address || "").trim();
      const rawQuery = (args.query || "").trim();
      let address = rawAddress;
      if (!address && rawQuery) {
        const directMint = parseSolanaMint(rawQuery) || canonicalSolanaMint(rawQuery);
        if (directMint) {
          address = directMint;
        } else {
          const pairs = await searchDexPairs(rawQuery, fetch, env);
          const sol = pairs.find((p) => (p.chainId || "").toLowerCase() === "solana" && p.baseToken?.address);
          address = sol?.baseToken?.address || pairs[0]?.baseToken?.address || "";
        }
      }
      if (!address) {
        const snap = await buildSentinelMonitor(env);
        return `SynScan Sentinel lanes @ ${snap.at}: ${snap.lanes.map((l) => `${l.name}=${l.status}`).join(", ")}. Provide a token mint or symbol to scan a specific asset.`;
      }
      const cross = await crossVerifyTokenMarket({
        address,
        chainId: args.chainId || (isEvmAddress(address) ? "ethereum" : "solana"),
        env,
      });
      return `SynScan check for ${address}: ${cross.summary}`;
    },
    wireNews: async (args) => {
      const items = await fetchCryptoHeadlines(fetch, env);
      const cat = (args.category || "").trim().toLowerCase();
      const filtered = cat && cat !== "all" ? items.filter((i) => i.category === cat) : items;
      const limit = Math.max(1, Math.min(8, Number(args.limit) || 5));
      if (!filtered.length) return "The Wire: no live headlines returned right now. Do not invent news.";
      return `The Wire (${cat || "all"}): ${formatCryptoHeadlines(filtered.slice(0, limit))}`;
    },
    ownerBrief: async () => {
      const brief = await collectOwnerBrief(env);
      return brief.spoken;
    },
    ownerDiagnostics: async (userId) => buildOwnerDiagnosticsReport(env, userId ?? undefined),
    ownerDeploymentStatus: async () => buildDeploymentStatusReport(env),
    ownerDevTask: async (args, userId) => {
      const command = (args.command || "").trim();
      const action = (args.action || (command ? "create" : "status")).trim().toLowerCase();
      if (action === "create" || action === "start" || action === "run") {
        if (command.length < 4) return "bad_arguments: command required to start an owner task";
        if (/\b(?:enable|activate|turn\s+on|arm|start)\b.*\blive\s+(?:trad|exec|swap|order)/i.test(command)) {
          return "Owner task status=blocked (live_trading_hard_off). ALEXIS_LIVE_EXECUTION_HARD_OFF is true; Alexis must remain strictly in paper-trading mode.";
        }
        const job = await createOwnerJob(userId || "owner", command, env);
        return [
          `Owner task ${job.id.slice(0, 8)} (${job.kind}) status=${job.status}.`,
          job.requiresApproval ? `Requires explicit owner approval (${job.approvalKind || "protected_action"}). Nothing destructive or production-facing was executed.` : "",
          job.result || job.progress,
        ]
          .filter(Boolean)
          .join(" ");
      }
      const snap = await listOwnerJobsSynced(env, userId ?? undefined);
      const open = snap.jobs.filter((j) => !["completed", "cancelled", "failed"].includes(j.status));
      const approvals = snap.jobs.filter((j) => j.status === "awaiting_approval");
      return [
        `Owner dev queue: emergency stop ${snap.halted ? "ACTIVE" : "off"}, ${snap.jobs.length} total, ${open.length} open, ${approvals.length} awaiting approval.`,
        open.length ? `Open: ${open.slice(0, 5).map((j) => `${j.kind}[${j.status}]`).join(", ")}.` : "",
      ]
        .filter(Boolean)
        .join(" ");
    },
    ownerInstructions: async (args, userId) => {
      if (!userId) return "Owner user id unavailable.";
      const action = (args.action || "list").trim().toLowerCase();
      if (action === "save" || action === "add") {
        const instruction = (args.instruction || "").trim();
        if (instruction.length < 8) return "bad_arguments: instruction must be at least 8 characters";
        const saved = await saveOwnerInstruction(env, userId, instruction, "hera-tool");
        return saved
          ? `Saved synchronized owner instruction across devices: "${instruction.slice(0, 200)}".`
          : "Instruction was rejected (must not contain secrets) or Supabase storage is unavailable.";
      }
      const rows = await readOwnerInstructions(env, userId);
      if (!rows.length) return "No synchronized owner instructions are saved yet.";
      return `Synchronized owner instructions (${rows.length}): ${rows.slice(0, 10).map((r, i) => `${i + 1}) ${r.instruction}`).join(" | ")}`;
    },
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
  context?: ToolAuthContext,
): Promise<ToolText> {
  if (REFUSED.test(name) || !APPROVED.some((tool) => tool.name === name)) {
    return { ok: false, error: "tool_not_approved" };
  }
  if (isOwnerOnlyTool(name, args) && context?.owner !== true) {
    return { ok: false, error: "owner_only_tool" };
  }
  const record = args && typeof args === "object" ? args as Record<string, unknown> : {};
  if (name === "venue_desk") return { ok: true, text: await runners.venueDesk() };
  if (name === "alexus_learning") return { ok: true, text: await runners.alexusLearning() };
  if (name === "gateway_status") return { ok: true, text: await runners.gatewayStatus() };
  if (name === "sentinel_status") return { ok: true, text: await runners.sentinelStatus() };
  if (name === "synscan_check") {
    if (!runners.synscanCheck) return { ok: false, error: "tool_not_approved" };
    return {
      ok: true,
      text: await runners.synscanCheck({
        address: typeof record.address === "string" ? record.address.trim() : undefined,
        query: typeof record.query === "string" ? record.query.trim() : undefined,
        chainId: typeof record.chainId === "string" ? record.chainId.trim() : undefined,
      }),
    };
  }
  if (name === "wire_news") {
    if (!runners.wireNews) return { ok: false, error: "tool_not_approved" };
    return {
      ok: true,
      text: await runners.wireNews({
        category: typeof record.category === "string" ? record.category.trim() : undefined,
        limit: typeof record.limit === "number" ? record.limit : Number(record.limit) || undefined,
      }),
    };
  }
  if (name === "owner_brief") {
    if (!runners.ownerBrief) return { ok: false, error: "tool_not_approved" };
    return { ok: true, text: await runners.ownerBrief() };
  }
  if (name === "owner_diagnostics") {
    if (!runners.ownerDiagnostics) return { ok: false, error: "tool_not_approved" };
    return { ok: true, text: await runners.ownerDiagnostics(context?.userId) };
  }
  if (name === "owner_deployment_status") {
    if (!runners.ownerDeploymentStatus) return { ok: false, error: "tool_not_approved" };
    return { ok: true, text: await runners.ownerDeploymentStatus() };
  }
  if (name === "owner_dev_task") {
    if (!runners.ownerDevTask) return { ok: false, error: "tool_not_approved" };
    return {
      ok: true,
      text: await runners.ownerDevTask(
        {
          action: typeof record.action === "string" ? record.action.trim() : undefined,
          command: typeof record.command === "string" ? record.command.trim() : undefined,
        },
        context?.userId,
      ),
    };
  }
  if (name === "owner_instructions") {
    if (!runners.ownerInstructions) return { ok: false, error: "tool_not_approved" };
    return {
      ok: true,
      text: await runners.ownerInstructions(
        {
          action: typeof record.action === "string" ? record.action.trim() : "list",
          instruction: typeof record.instruction === "string" ? record.instruction.trim() : undefined,
        },
        context?.userId,
      ),
    };
  }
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
