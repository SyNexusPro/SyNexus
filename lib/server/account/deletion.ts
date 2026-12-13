/**
 * Secure in-app account deletion.
 * Requires an authenticated bearer session. Purges app data then deletes the auth user.
 * Does not touch production without SUPABASE_SERVICE_ROLE_KEY / DB URL configured.
 */
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import postgres from "postgres";
import { supabaseAdminKey } from "../supabaseKeys.js";

type Env = Record<string, string | undefined>;

export type AccountDeletionResult =
  | { ok: true; deletedUserId: string; purged: string[]; note: string }
  | { ok: false; error: string; code: "unauthorized" | "misconfigured" | "failed" | "invalid" };

function adminClient(env: Env): SupabaseClient | null {
  const url = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
  const key = supabaseAdminKey(env);
  if (!url || !key) return null;
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

function connectDb(env: Env): postgres.Sql | null {
  const url = (env.SUPABASE_DB_URL || env.POSTGRES_URL || env.DATABASE_URL || "").trim();
  if (!url) return null;
  return postgres(url, { max: 1, idle_timeout: 1, connect_timeout: 8, onnotice: () => undefined });
}

async function recordRequest(env: Env, userId: string, email: string | null): Promise<void> {
  const sql = connectDb(env);
  if (!sql) return;
  try {
    await sql`
      create table if not exists public.account_deletion_requests (
        id bigserial primary key,
        user_id uuid not null,
        email text,
        requested_at timestamptz not null default now(),
        completed_at timestamptz,
        status text not null default 'pending'
      )
    `;
    await sql`
      insert into public.account_deletion_requests (user_id, email, status, completed_at)
      values (${userId}, ${email}, 'processing', null)
    `;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

async function markCompleted(env: Env, userId: string, status: "completed" | "failed"): Promise<void> {
  const sql = connectDb(env);
  if (!sql) return;
  try {
    await sql`
      update public.account_deletion_requests
      set status = ${status}, completed_at = now()
      where user_id = ${userId} and completed_at is null
    `;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

/** Best-effort purge of known user-owned rows. Missing tables are ignored. */
async function purgeUserRows(env: Env, userId: string): Promise<string[]> {
  const sql = connectDb(env);
  const purged: string[] = [];
  if (!sql) return purged;
  const statements: Array<{ label: string; sql: string }> = [
    { label: "watchlist_tokens", sql: `delete from public.watchlist_tokens where watchlist_id in (select id from public.watchlists where user_id = $1)` },
    { label: "watchlists", sql: `delete from public.watchlists where user_id = $1` },
    { label: "membership_accounts", sql: `delete from public.membership_accounts where user_id = $1` },
    { label: "alexis_customer_settings", sql: `delete from public.alexis_customer_settings where user_id = $1` },
    { label: "hera_mind_consent", sql: `delete from public.hera_mind_consent where user_id = $1` },
    { label: "hera_mind_audit", sql: `delete from public.hera_mind_audit where user_id = $1` },
    { label: "community_blocks", sql: `delete from public.community_blocks where user_id = $1 or blocked_user_id = $1` },
    { label: "community_reports", sql: `delete from public.community_reports where reporter_id = $1` },
    { label: "profiles", sql: `update public.profiles set display_name = 'Deleted Operator', bio = null, avatar_url = null, paid_plan = 'FREE' where id = $1` },
  ];
  try {
    for (const step of statements) {
      try {
        await sql.unsafe(step.sql, [userId]);
        purged.push(step.label);
      } catch {
        /* table may not exist in every environment */
      }
    }
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
  return purged;
}

export async function deleteAuthenticatedAccount(
  env: Env,
  input: { userId: string; email: string | null; confirmPhrase: string },
): Promise<AccountDeletionResult> {
  const phrase = input.confirmPhrase.trim().toUpperCase();
  if (phrase !== "DELETE") {
    return { ok: false, code: "invalid", error: "Type DELETE to confirm permanent account deletion." };
  }
  if (!input.userId) {
    return { ok: false, code: "unauthorized", error: "Sign in to delete your account in-app." };
  }

  const admin = adminClient(env);
  if (!admin) {
    return {
      ok: false,
      code: "misconfigured",
      error: "Account deletion is temporarily unavailable. Email support to complete your request.",
    };
  }

  await recordRequest(env, input.userId, input.email);
  try {
    const purged = await purgeUserRows(env, input.userId);
    const { error } = await admin.auth.admin.deleteUser(input.userId);
    if (error) {
      await markCompleted(env, input.userId, "failed");
      return { ok: false, code: "failed", error: error.message || "Auth user deletion failed." };
    }
    await markCompleted(env, input.userId, "completed");
    return {
      ok: true,
      deletedUserId: input.userId,
      purged,
      note: "Account auth identity deleted. App data associated with this user was purged where tables exist.",
    };
  } catch (error) {
    await markCompleted(env, input.userId, "failed");
    return {
      ok: false,
      code: "failed",
      error: error instanceof Error ? error.message : "Account deletion failed.",
    };
  }
}
