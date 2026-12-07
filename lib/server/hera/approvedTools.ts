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

export type ToolText = { ok: true; text: string } | { ok: false; error: "tool_not_approved" | "bad_arguments" };

export type ApprovedRunners = {
  venueDesk: () => Promise<string>;
  alexusLearning: () => Promise<string>;
  routeCompare: (mint: string) => Promise<RouteComparison>;
  memorySearch: (query: string) => Promise<string>;
  gatewayStatus: () => Promise<string>;
  sentinelStatus: () => Promise<string>;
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
  const mint = typeof record.mint === "string" ? record.mint.trim() : "";
  if (!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(mint)) return { ok: false, error: "bad_arguments" };
  const route = await runners.routeCompare(mint);
  return { ok: true, text: route.note };
}
