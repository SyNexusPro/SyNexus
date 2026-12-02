/**
 * In-process event ring for Cursor. Append-only, no secrets, no PII payloads.
 * Survives only for the current server process (fine for local Vite + one Vercel instance).
 */

export type CursorEventKind =
  | "app.boot"
  | "auth.sign_in"
  | "auth.sign_out"
  | "auth.sign_up"
  | "academy.progress"
  | "scan.completed"
  | "pulse.updated"
  | "api.error"
  | "content.published"
  | "session.opened"
  | "session.closed";

export type CursorEvent = {
  id: string;
  kind: CursorEventKind;
  at: string;
  summary: string;
  /** Non-secret context only. */
  data?: Record<string, string | number | boolean | null>;
};

const MAX_EVENTS = 500;
const ring: CursorEvent[] = [];
let seq = 0;

export function recordCursorEvent(
  kind: CursorEventKind,
  summary: string,
  data?: CursorEvent["data"],
): CursorEvent {
  seq += 1;
  const event: CursorEvent = {
    id: `evt_${Date.now().toString(36)}_${seq}`,
    kind,
    at: new Date().toISOString(),
    summary: summary.replace(/\s+/g, " ").trim().slice(0, 240),
    data,
  };
  ring.unshift(event);
  if (ring.length > MAX_EVENTS) ring.length = MAX_EVENTS;
  return event;
}

export function listCursorEvents(options: {
  limit?: number;
  sinceId?: string | null;
  kind?: string | null;
}): { events: CursorEvent[]; cursor: string | null } {
  const limit = Math.min(100, Math.max(1, options.limit ?? 40));
  let rows = ring;
  if (options.kind) {
    const kind = options.kind.trim();
    rows = rows.filter((event) => event.kind === kind);
  }
  if (options.sinceId) {
    const idx = rows.findIndex((event) => event.id === options.sinceId);
    rows = idx >= 0 ? rows.slice(0, idx) : rows;
  }
  const events = rows.slice(0, limit);
  return { events, cursor: events[0]?.id ?? null };
}

/** Seed a boot marker once per process so the feed is never empty after start. */
let booted = false;
export function ensureCursorBootEvent(): void {
  if (booted) return;
  booted = true;
  recordCursorEvent("app.boot", "SyNexus Cursor read surface is live in this process.");
}
