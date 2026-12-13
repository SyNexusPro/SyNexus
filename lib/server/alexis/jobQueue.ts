/**
 * Durable-leaning job queue for Alexis workers.
 * Uses Postgres when available; otherwise process-local queue (explicitly labeled).
 * Live trading jobs are never auto-executed here.
 */
import postgres from "postgres";

type Env = Record<string, string | undefined>;

export type AlexisJobKind =
  | "recon_tick"
  | "risk_recompute"
  | "reconcile_paper"
  | "heartbeat"
  | "sentinel_refresh";

export type AlexisJob = {
  id: string;
  userId: string | null;
  kind: AlexisJobKind;
  payload: Record<string, unknown>;
  status: "queued" | "running" | "done" | "failed";
  createdAt: string;
  updatedAt: string;
};

const localQueue: AlexisJob[] = [];

function connect(env: Env): postgres.Sql | null {
  const url = (env.SUPABASE_DB_URL || env.POSTGRES_URL || env.DATABASE_URL || "").trim();
  if (!url) return null;
  return postgres(url, { max: 1, idle_timeout: 1, connect_timeout: 8, onnotice: () => undefined });
}

const SCHEMA = `
create table if not exists public.alexis_job_queue (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists alexis_job_queue_status_idx on public.alexis_job_queue (status, created_at);
-- Always re-assert RLS + revoke client grants (table may have been created earlier without locks).
alter table public.alexis_job_queue enable row level security;
revoke all on table public.alexis_job_queue from anon, authenticated;
`;

export async function enqueueAlexisJob(
  env: Env,
  input: { userId?: string | null; kind: AlexisJobKind; payload?: Record<string, unknown> },
): Promise<{ ok: true; job: AlexisJob; backend: "postgres" | "process-local" } | { ok: false; error: string }> {
  const now = new Date().toISOString();
  const sql = connect(env);
  if (!sql) {
    const job: AlexisJob = {
      id: `local-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
      userId: input.userId ?? null,
      kind: input.kind,
      payload: input.payload || {},
      status: "queued",
      createdAt: now,
      updatedAt: now,
    };
    localQueue.push(job);
    return { ok: true, job, backend: "process-local" };
  }
  try {
    await sql.unsafe(SCHEMA);
    const rows = await sql<Record<string, unknown>[]>`
      insert into public.alexis_job_queue (user_id, kind, payload, status)
      values (${input.userId ?? null}, ${input.kind}, ${sql.json((input.payload || {}) as never)}, 'queued')
      returning id, user_id, kind, payload, status, created_at, updated_at
    `;
    const row = rows[0];
    const job: AlexisJob = {
      id: String(row.id),
      userId: row.user_id ? String(row.user_id) : null,
      kind: row.kind as AlexisJobKind,
      payload: (row.payload as Record<string, unknown>) || {},
      status: "queued",
      createdAt: new Date(String(row.created_at)).toISOString(),
      updatedAt: new Date(String(row.updated_at)).toISOString(),
    };
    return { ok: true, job, backend: "postgres" };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "enqueue failed" };
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export function listLocalQueuedJobs(): AlexisJob[] {
  return localQueue.filter((j) => j.status === "queued").slice();
}

/** Paper/heartbeat only — never places live orders. */
export async function processNextLocalJob(): Promise<AlexisJob | null> {
  const job = localQueue.find((j) => j.status === "queued");
  if (!job) return null;
  job.status = "running";
  job.updatedAt = new Date().toISOString();
  // Intentionally no live execution.
  job.status = "done";
  job.updatedAt = new Date().toISOString();
  return job;
}
