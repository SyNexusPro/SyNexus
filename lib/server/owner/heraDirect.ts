import crypto from "node:crypto";
import postgres from "postgres";
import { sanitizeOwnerHeraTurns, type OwnerHeraTurn } from "../../ownerHeraThread.js";

type Env = Record<string, string | undefined>;

const SCHEMA = `
create table if not exists public.owner_hera_direct (
  user_id uuid primary key,
  turns jsonb not null default '[]'::jsonb,
  push_endpoint text,
  push_p256dh text,
  push_auth text,
  updated_at timestamptz not null default now()
);
create table if not exists public.owner_hera_audit (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  action text not null,
  created_at timestamptz not null default now()
);
create table if not exists public.owner_hera_instructions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  instruction text not null,
  instruction_hash text not null,
  source text not null default 'owner',
  created_at timestamptz not null default now(),
  unique (user_id, instruction_hash)
);
create table if not exists public.owner_bound_devices (
  device_id text primary key,
  user_id uuid not null,
  device_label text not null default 'Hera Companion',
  platform text not null default 'android',
  grant_hash text not null default '',
  bound_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  revoked_at timestamptz
);
create table if not exists public.owner_hera_jobs_store (
  id text primary key,
  owner_user_id uuid not null,
  command text not null,
  kind text not null,
  status text not null,
  progress text not null default '',
  result text not null default '',
  requires_approval boolean not null default false,
  approval_kind text not null default '',
  log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.owner_hera_jobs_state (
  id text primary key,
  halted boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table public.owner_hera_direct enable row level security;
alter table public.owner_hera_audit enable row level security;
alter table public.owner_hera_instructions enable row level security;
alter table public.owner_bound_devices enable row level security;
alter table public.owner_hera_jobs_store enable row level security;
alter table public.owner_hera_jobs_state enable row level security;
`;

const readyUrls = new Set<string>();
const instructionCache = new Map<string, { at: number; rows: OwnerInstructionRow[] }>();
const INSTRUCTION_CACHE_MS = 30_000;

export type OwnerInstructionRow = {
  id: string;
  instruction: string;
  source: string;
  createdAt: string;
};

export type OwnerBoundDeviceRow = {
  deviceId: string;
  deviceLabel: string;
  platform: string;
  boundAt: string;
  lastSeenAt: string;
  revokedAt: string | null;
};

export type OwnerJobDbRecord = {
  id: string;
  ownerUserId: string;
  command: string;
  kind: string;
  status: string;
  progress: string;
  result: string;
  requiresApproval: boolean;
  approvalKind: string;
  createdAt: string;
  updatedAt: string;
  log: { at: string; message: string }[];
};

function dbUrl(env: Env): string {
  return (env.SUPABASE_DB_URL || env.POSTGRES_URL || env.DATABASE_URL || "").trim();
}

function connect(env: Env): { sql: postgres.Sql; url: string } | null {
  const url = dbUrl(env);
  if (!url) return null;
  return {
    sql: postgres(url, { max: 1, idle_timeout: 1, connect_timeout: 8, onnotice: () => undefined }),
    url,
  };
}

async function ready(sql: postgres.Sql, url: string): Promise<void> {
  if (readyUrls.has(url)) return;
  await sql.unsafe(SCHEMA);
  readyUrls.add(url);
}

function hashValue(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export async function recordOwnerHeraAccess(env: Env, userId: string, action: string): Promise<void> {
  const conn = connect(env);
  if (!conn) return;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_audit (user_id, action)
      values (${userId}, ${action.slice(0, 40)})
    `;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function readOwnerHeraThread(env: Env, userId: string): Promise<OwnerHeraTurn[]> {
  const conn = connect(env);
  if (!conn) return [];
  try {
    await ready(conn.sql, conn.url);
    const rows = await conn.sql<{ turns: unknown }[]>`
      select turns from public.owner_hera_direct where user_id = ${userId} limit 1
    `;
    return sanitizeOwnerHeraTurns(rows[0]?.turns);
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function writeOwnerHeraThread(env: Env, userId: string, turns: OwnerHeraTurn[]): Promise<boolean> {
  const conn = connect(env);
  if (!conn) return false;
  const clean = sanitizeOwnerHeraTurns(turns);
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_direct (user_id, turns, updated_at)
      values (${userId}, ${conn.sql.json(clean)}, now())
      on conflict (user_id) do update
        set turns = excluded.turns,
            updated_at = now()
    `;
    return true;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function saveOwnerHeraPush(
  env: Env,
  userId: string,
  subscription: { endpoint: string; p256dh: string; auth: string },
): Promise<boolean> {
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_direct (user_id, push_endpoint, push_p256dh, push_auth, updated_at)
      values (${userId}, ${subscription.endpoint}, ${subscription.p256dh}, ${subscription.auth}, now())
      on conflict (user_id) do update
        set push_endpoint = excluded.push_endpoint,
            push_p256dh = excluded.push_p256dh,
            push_auth = excluded.push_auth,
            updated_at = now()
    `;
    await conn.sql`
      insert into public.owner_hera_audit (user_id, action)
      values (${userId}, ${"push_registered"})
    `;
    return true;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function readOwnerInstructions(env: Env, userId: string): Promise<OwnerInstructionRow[]> {
  const cached = instructionCache.get(userId);
  if (cached && Date.now() - cached.at < INSTRUCTION_CACHE_MS) return cached.rows;
  const conn = connect(env);
  if (!conn) return [];
  try {
    await ready(conn.sql, conn.url);
    const rows = await conn.sql<{ id: string; instruction: string; source: string; created_at: string }[]>`
      select id, instruction, source, created_at
      from public.owner_hera_instructions
      where user_id = ${userId}
      order by created_at desc
      limit 25
    `;
    const mapped = rows.map((row) => ({
      id: String(row.id),
      instruction: String(row.instruction),
      source: String(row.source || "owner"),
      createdAt: new Date(row.created_at).toISOString(),
    }));
    instructionCache.set(userId, { at: Date.now(), rows: mapped });
    return mapped;
  } catch {
    return [];
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function saveOwnerInstruction(
  env: Env,
  userId: string,
  instruction: string,
  source = "owner",
): Promise<boolean> {
  const cleaned = instruction.replace(/\s+/g, " ").trim().slice(0, 400);
  if (cleaned.length < 8) return false;
  if (/\b(?:sk-|sk_|eyJ|password|private key|seed phrase|api key)\b/i.test(cleaned)) return false;
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_instructions (user_id, instruction, instruction_hash, source)
      values (${userId}, ${cleaned}, ${hashValue(`${userId}:${cleaned.toLowerCase()}`)}, ${source.slice(0, 40)})
      on conflict (user_id, instruction_hash) do nothing
    `;
    await conn.sql`
      insert into public.owner_hera_audit (user_id, action)
      values (${userId}, ${"instruction_saved"})
    `;
    instructionCache.delete(userId);
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function deleteOwnerInstruction(env: Env, userId: string, id: string): Promise<boolean> {
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      delete from public.owner_hera_instructions
      where id = ${id} and user_id = ${userId}
    `;
    instructionCache.delete(userId);
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function upsertOwnerBoundDevice(
  env: Env,
  input: {
    deviceId: string;
    userId: string;
    deviceLabel?: string;
    platform?: string;
    grant?: string;
  },
): Promise<boolean> {
  const deviceId = input.deviceId.trim().slice(0, 128);
  if (!deviceId) return false;
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    const grantHash = input.grant ? hashValue(input.grant) : "";
    await conn.sql`
      insert into public.owner_bound_devices (device_id, user_id, device_label, platform, grant_hash, bound_at, last_seen_at, revoked_at)
      values (
        ${deviceId},
        ${input.userId},
        ${(input.deviceLabel || "Hera Companion").slice(0, 80)},
        ${(input.platform || "android").slice(0, 32)},
        ${grantHash},
        now(),
        now(),
        null
      )
      on conflict (device_id) do update
        set user_id = excluded.user_id,
            device_label = excluded.device_label,
            platform = excluded.platform,
            grant_hash = case when excluded.grant_hash <> '' then excluded.grant_hash else public.owner_bound_devices.grant_hash end,
            last_seen_at = now(),
            revoked_at = null
    `;
    await conn.sql`
      insert into public.owner_hera_audit (user_id, action)
      values (${input.userId}, ${"device_bound"})
    `;
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function isOwnerDeviceRevoked(env: Env, deviceId: string): Promise<boolean> {
  const trimmed = deviceId.trim().slice(0, 128);
  if (!trimmed) return false;
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    const rows = await conn.sql<{ revoked_at: string | null }[]>`
      select revoked_at from public.owner_bound_devices where device_id = ${trimmed} limit 1
    `;
    return Boolean(rows[0]?.revoked_at);
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function listOwnerBoundDevices(env: Env, userId: string): Promise<OwnerBoundDeviceRow[]> {
  const conn = connect(env);
  if (!conn) return [];
  try {
    await ready(conn.sql, conn.url);
    const rows = await conn.sql<{
      device_id: string;
      device_label: string;
      platform: string;
      bound_at: string;
      last_seen_at: string;
      revoked_at: string | null;
    }[]>`
      select device_id, device_label, platform, bound_at, last_seen_at, revoked_at
      from public.owner_bound_devices
      where user_id = ${userId}
      order by last_seen_at desc
      limit 20
    `;
    return rows.map((row) => ({
      deviceId: row.device_id,
      deviceLabel: row.device_label,
      platform: row.platform,
      boundAt: new Date(row.bound_at).toISOString(),
      lastSeenAt: new Date(row.last_seen_at).toISOString(),
      revokedAt: row.revoked_at ? new Date(row.revoked_at).toISOString() : null,
    }));
  } catch {
    return [];
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function revokeOwnerBoundDevice(env: Env, userId: string, deviceId: string): Promise<boolean> {
  const trimmed = deviceId.trim().slice(0, 128);
  if (!trimmed) return false;
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      update public.owner_bound_devices
      set revoked_at = now()
      where device_id = ${trimmed} and user_id = ${userId}
    `;
    await conn.sql`
      insert into public.owner_hera_audit (user_id, action)
      values (${userId}, ${"device_revoked"})
    `;
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function syncOwnerJobToDb(env: Env, job: OwnerJobDbRecord): Promise<boolean> {
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_jobs_store (
        id, owner_user_id, command, kind, status, progress, result,
        requires_approval, approval_kind, log, created_at, updated_at
      ) values (
        ${job.id}, ${job.ownerUserId}, ${job.command}, ${job.kind}, ${job.status},
        ${job.progress}, ${job.result}, ${job.requiresApproval}, ${job.approvalKind},
        ${conn.sql.json(job.log)}, ${job.createdAt}::timestamptz, ${job.updatedAt}::timestamptz
      )
      on conflict (id) do update
        set status = excluded.status,
            progress = excluded.progress,
            result = excluded.result,
            requires_approval = excluded.requires_approval,
            approval_kind = excluded.approval_kind,
            log = excluded.log,
            updated_at = excluded.updated_at
    `;
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function readOwnerJobsFromDb(
  env: Env,
  ownerUserId?: string,
): Promise<{ halted: boolean; jobs: OwnerJobDbRecord[] } | null> {
  const conn = connect(env);
  if (!conn) return null;
  try {
    await ready(conn.sql, conn.url);
    const [stateRows, jobRows] = await Promise.all([
      conn.sql<{ halted: boolean }[]>`
        select halted from public.owner_hera_jobs_state where id = 'global' limit 1
      `,
      ownerUserId
        ? conn.sql<Record<string, unknown>[]>`
            select id, owner_user_id, command, kind, status, progress, result,
                   requires_approval, approval_kind, log, created_at, updated_at
            from public.owner_hera_jobs_store
            where owner_user_id = ${ownerUserId}
            order by updated_at desc
            limit 40
          `
        : conn.sql<Record<string, unknown>[]>`
            select id, owner_user_id, command, kind, status, progress, result,
                   requires_approval, approval_kind, log, created_at, updated_at
            from public.owner_hera_jobs_store
            order by updated_at desc
            limit 40
          `,
    ]);
    return {
      halted: Boolean(stateRows[0]?.halted),
      jobs: jobRows.map((row) => ({
        id: String(row.id),
        ownerUserId: String(row.owner_user_id),
        command: String(row.command ?? ""),
        kind: String(row.kind ?? "unknown"),
        status: String(row.status ?? "queued"),
        progress: String(row.progress ?? ""),
        result: String(row.result ?? ""),
        requiresApproval: Boolean(row.requires_approval),
        approvalKind: String(row.approval_kind ?? ""),
        createdAt: new Date(String(row.created_at)).toISOString(),
        updatedAt: new Date(String(row.updated_at)).toISOString(),
        log: Array.isArray(row.log) ? (row.log as { at: string; message: string }[]) : [],
      })),
    };
  } catch {
    return null;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function setOwnerJobsHaltedDb(env: Env, halted: boolean): Promise<boolean> {
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    await conn.sql`
      insert into public.owner_hera_jobs_state (id, halted, updated_at)
      values ('global', ${halted}, now())
      on conflict (id) do update
        set halted = excluded.halted,
            updated_at = now()
    `;
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export function buildOwnerPushPayload(title: string, body: string): string {
  return JSON.stringify({
    title: title.slice(0, 80),
    body: body.slice(0, 180),
    url: "/owner/hera",
    tag: "synexus-hera",
    icon: "/hera/hera-face.png",
  });
}

export async function notifyOwnerHera(env: Env, title: string, body: string): Promise<boolean> {
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return false;
  const conn = connect(env);
  if (!conn) return false;
  try {
    await ready(conn.sql, conn.url);
    const rows = await conn.sql<{ push_endpoint: string; push_p256dh: string; push_auth: string }[]>`
      select push_endpoint, push_p256dh, push_auth
      from public.owner_hera_direct
      where push_endpoint is not null
        and push_p256dh is not null
        and push_auth is not null
    `;
    if (!rows.length) return false;
    const webpush = await import("web-push");
    webpush.setVapidDetails(env.VAPID_SUBJECT?.trim() || "mailto:thesynexus@synexus.pro", publicKey, privateKey);
    const payload = buildOwnerPushPayload(title, body);
    await Promise.all(
      rows.map((row) =>
        webpush
          .sendNotification(
            { endpoint: row.push_endpoint, keys: { p256dh: row.push_p256dh, auth: row.push_auth } },
            payload,
          )
          .catch(() => undefined),
      ),
    );
    return true;
  } catch {
    return false;
  } finally {
    await conn.sql.end({ timeout: 2 }).catch(() => undefined);
  }
}
