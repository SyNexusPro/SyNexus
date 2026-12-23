/**
 * D10-W02 — Heartbeat publisher for Alexis learning / paper desk.
 * Reads the learning worker STATUS.json. Absence or age > threshold is honest downtime.
 */
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

export const HEARTBEAT_STALE_MS = 10 * 60 * 1000;

export type Heartbeat = {
  alive: boolean;
  updatedAt: string | null;
  ageMs: number | null;
  liveTrading: false;
  source: string;
  note: string;
};

export function readHeartbeat(statusPath: string, nowMs = Date.now()): Heartbeat {
  if (!existsSync(statusPath)) {
    return {
      alive: false,
      updatedAt: null,
      ageMs: null,
      liveTrading: false,
      source: statusPath,
      note: "STATUS.json missing — learning worker is not publishing a heartbeat.",
    };
  }
  try {
    const raw = JSON.parse(readFileSync(statusPath, "utf8")) as { updatedAt?: string; liveTrading?: boolean };
    const updatedAt = typeof raw.updatedAt === "string" ? raw.updatedAt : null;
    const ageMs = updatedAt ? Math.max(0, nowMs - Date.parse(updatedAt)) : null;
    const alive = ageMs != null && Number.isFinite(ageMs) && ageMs <= HEARTBEAT_STALE_MS;
    return {
      alive,
      updatedAt,
      ageMs,
      liveTrading: false,
      source: statusPath,
      note: alive
        ? "Learning worker heartbeat is fresh. Live trading stays hard-off."
        : "Heartbeat is stale or unreadable. No role is reported as working from this file alone.",
    };
  } catch (error) {
    return {
      alive: false,
      updatedAt: null,
      ageMs: null,
      liveTrading: false,
      source: statusPath,
      note: `STATUS.json unreadable: ${error instanceof Error ? error.message : String(error)}`.slice(0, 160),
    };
  }
}

/** Test helper — write a fresh STATUS heartbeat without starting the worker. */
export function writeHeartbeatForTests(statusPath: string, at = new Date().toISOString()): void {
  mkdirSync(dirname(statusPath), { recursive: true, mode: 0o700 });
  writeFileSync(statusPath, JSON.stringify({ updatedAt: at, liveTrading: false }, null, 1), { mode: 0o600 });
}
