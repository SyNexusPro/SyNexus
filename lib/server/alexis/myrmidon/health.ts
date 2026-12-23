/**
 * Measurable Myrmidon Legion health — reads engine agents.json when present.
 * Does not spawn LLM processes. Live trading remains gated elsewhere.
 */
import { readFileSync, existsSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { CORPS_DIVISIONS, buildMyrmidonRoster } from "./inventory.js";
import { HARD_MAX_EXPOSURE_PCT } from "../riskEngine.js";

export type MyrmidonAgentHealth = {
  id: string;
  division: string;
  myrmidon: string;
  state: "working" | "idle" | "blocked" | "unknown";
  assignment: string;
  lastMetric: string;
  maySubmitOrders: false;
  measurable: true;
};

export type MyrmidonHealthSnapshot = {
  at: string;
  source: string;
  totals: { working: number; idle: number; blocked: number; unknown: number; tracked: number };
  hardMaxExposurePct: number;
  agents: MyrmidonAgentHealth[];
  notes: string[];
};

/** The engine rewrites agents.json every tick. Older than this means it is not running. */
export const AGENTS_STALE_MS = 60 * 60 * 1000;
let staleSince: string | null = null;

function loadAgentsJson(): Array<Record<string, unknown>> | null {
  staleSince = null;
  const candidates = [
    resolve(process.cwd(), "vendor/alexus-engine/data/corps/agents.json"),
    resolve(process.env.HOME || "", "Alexus/data/corps/agents.json"),
  ];
  for (const path of candidates) {
    if (!existsSync(path)) continue;
    try {
      const writtenAt = statSync(path).mtimeMs;
      if (Date.now() - writtenAt > AGENTS_STALE_MS) {
        staleSince = new Date(writtenAt).toISOString();
        continue;
      }
      const raw = JSON.parse(readFileSync(path, "utf8"));
      if (Array.isArray(raw)) return raw as Array<Record<string, unknown>>;
      if (raw && Array.isArray(raw.agents)) return raw.agents as Array<Record<string, unknown>>;
    } catch {
      /* try next */
    }
  }
  return null;
}

export function buildMyrmidonHealthSnapshot(): MyrmidonHealthSnapshot {
  const at = new Date().toISOString();
  const roster = buildMyrmidonRoster();
  const live = loadAgentsJson();
  const byId = new Map((live || []).map((a) => [String(a.id), a]));
  const notes: string[] = [];
  if (staleSince) notes.push(`agents.json was last written ${staleSince}. The engine is not running, so no role is reported as working.`);
  else if (!live) notes.push("agents.json not readable — falling back to static roster with unknown runtime state.");
  else notes.push(`Loaded ${live.length} runtime rows from corps agents.json.`);

  const agents: MyrmidonAgentHealth[] = roster.map((row) => {
    const liveRow = byId.get(row.id);
    const stateRaw = String(liveRow?.state || "unknown").toLowerCase();
    const state =
      stateRaw === "working" || stateRaw === "idle" || stateRaw === "blocked" ? stateRaw : "unknown";
    return {
      id: row.id,
      division: row.corpsDivisionId,
      myrmidon: row.myrmidonDivision,
      state,
      assignment: String(liveRow?.assignment || row.assignment),
      lastMetric: String(liveRow?.lastMetric || ""),
      maySubmitOrders: false,
      measurable: true,
    };
  });

  const totals = {
    working: agents.filter((a) => a.state === "working").length,
    idle: agents.filter((a) => a.state === "idle").length,
    blocked: agents.filter((a) => a.state === "blocked").length,
    unknown: agents.filter((a) => a.state === "unknown").length,
    tracked: agents.length,
  };

  const idleOracle = agents.filter((a) => a.division === "D03" && a.state === "idle");
  if (idleOracle.length) {
    notes.push(
      `Oracle idle: ${idleOracle.map((a) => a.id).join(", ")} — typically waiting on qualify gate (elite/qualify).`,
    );
  }
  const blockedAegis = agents.filter((a) => a.division === "D07" && a.state === "blocked");
  if (blockedAegis.length) {
    notes.push(
      `Aegis blocked ${blockedAegis.length}/10 — capital ceiling/fee reserve protection (hard max ${HARD_MAX_EXPOSURE_PCT}%). Use simulated balances for tests; do not deposit real funds.`,
    );
  }

  notes.push(
    `Divisions mapped: ${CORPS_DIVISIONS.map((d) => d.id).join(", ")}. Role-on-cycle architecture preserved.`,
  );

  return {
    at,
    source: live ? "agents.json + inventory mirror" : "inventory mirror only",
    totals,
    hardMaxExposurePct: HARD_MAX_EXPOSURE_PCT,
    agents,
    notes,
  };
}
