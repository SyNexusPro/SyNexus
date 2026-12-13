/**
 * Read-only Cursor snapshots. Never returns passwords, tokens, emails in full,
 * recovery phrases, or service-role keys.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdminKey } from "../supabaseKeys.js";
import { ensureCursorBootEvent, listCursorEvents, type CursorEvent } from "./events.js";
import type { CursorEnv } from "./auth.js";

export type CursorUsersSnapshot = {
  ok: true;
  source: "supabase" | "unavailable";
  count: number;
  recent: Array<{
    userIdHash: string;
    createdAt: string | null;
    lastSignInAt: string | null;
    plan: string | null;
  }>;
  note: string;
};

export type CursorSessionsSnapshot = {
  ok: true;
  source: "process" | "unavailable";
  openSessions: number;
  recent: Array<{ id: string; kind: string; at: string; summary: string }>;
  note: string;
};

export type CursorContentSnapshot = {
  ok: true;
  source: "supabase" | "catalog" | "unavailable";
  academyLessons: number;
  academyProgressRows: number;
  communityPosts: number | null;
  note: string;
};

export type CursorErrorsSnapshot = {
  ok: true;
  source: "events" | "unavailable";
  recent: CursorEvent[];
  note: string;
};

function adminClient(env: CursorEnv): SupabaseClient | null {
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  const key = supabaseAdminKey(env);
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function hashId(value: string): string {
  let h = 0;
  for (let i = 0; i < value.length; i += 1) h = (h * 31 + value.charCodeAt(i)) >>> 0;
  return `u_${h.toString(16).padStart(8, "0")}`;
}

export async function readUsers(env: CursorEnv, limit = 25): Promise<CursorUsersSnapshot> {
  ensureCursorBootEvent();
  const admin = adminClient(env);
  if (!admin) {
    return {
      ok: true,
      source: "unavailable",
      count: 0,
      recent: [],
      note: "Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for user reads.",
    };
  }
  try {
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: Math.min(50, limit) });
    if (error) throw error;
    const users = data.users ?? [];
    const recent = users.slice(0, limit).map((user) => ({
      userIdHash: hashId(user.id),
      createdAt: user.created_at ?? null,
      lastSignInAt: user.last_sign_in_at ?? null,
      plan: null as string | null,
    }));
    return {
      ok: true,
      source: "supabase",
      count: users.length,
      recent,
      note: "Emails and full user ids are withheld. Hashes only.",
    };
  } catch (err) {
    return {
      ok: true,
      source: "unavailable",
      count: 0,
      recent: [],
      note: err instanceof Error ? err.message.slice(0, 160) : "User list unavailable.",
    };
  }
}

export function readSessions(): CursorSessionsSnapshot {
  ensureCursorBootEvent();
  const { events } = listCursorEvents({ limit: 40 });
  const sessionish = events.filter((event) => event.kind.startsWith("session.") || event.kind.startsWith("auth."));
  const open = sessionish.filter((event) => event.kind === "session.opened" || event.kind === "auth.sign_in").length;
  return {
    ok: true,
    source: "process",
    openSessions: open,
    recent: sessionish.slice(0, 20).map((event) => ({
      id: event.id,
      kind: event.kind,
      at: event.at,
      summary: event.summary,
    })),
    note: "Session rows are process-local event markers, not Supabase Auth session secrets.",
  };
}

export async function readContent(env: CursorEnv): Promise<CursorContentSnapshot> {
  ensureCursorBootEvent();
  const academyLessons = 15;
  const admin = adminClient(env);
  if (!admin) {
    return {
      ok: true,
      source: "catalog",
      academyLessons,
      academyProgressRows: 0,
      communityPosts: null,
      note: "CrYpt Academy lesson catalog is local. Progress table needs Supabase service role.",
    };
  }
  let academyProgressRows = 0;
  let communityPosts: number | null = null;
  try {
    const progress = await admin.from("hera_academy_progress").select("user_id", { count: "exact", head: true });
    if (!progress.error) academyProgressRows = progress.count ?? 0;
  } catch {
    /* table may be unapplied */
  }
  try {
    const posts = await admin.from("community_posts").select("id", { count: "exact", head: true });
    if (!posts.error) communityPosts = posts.count ?? 0;
  } catch {
    communityPosts = null;
  }
  return {
    ok: true,
    source: "supabase",
    academyLessons,
    academyProgressRows,
    communityPosts,
    note: "Content counts only. Post bodies and lesson scripts are not returned here.",
  };
}

export function readErrors(limit = 40): CursorErrorsSnapshot {
  ensureCursorBootEvent();
  const { events } = listCursorEvents({ limit, kind: "api.error" });
  return {
    ok: true,
    source: "events",
    recent: events,
    note: events.length
      ? "Recent api.error events from this process."
      : "No api.error events recorded in this process yet.",
  };
}

export function readEvents(limit = 40, sinceId?: string | null, kind?: string | null) {
  ensureCursorBootEvent();
  return { ok: true as const, ...listCursorEvents({ limit, sinceId, kind }) };
}
