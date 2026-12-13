/**
 * Durable Alexis customer settings / audit persistence (Supabase).
 * Falls back to process-local Maps when DB URL is absent — never claims durable without evidence.
 */
import postgres from "postgres";
import type { CustomerTradingRules } from "./riskEngine.js";

type Env = Record<string, string | undefined>;

export type AlexisPersistedSettings = {
  userId: string;
  customerRules: CustomerTradingRules | Record<string, unknown>;
  setupStep: number;
  tradingAuthorized: boolean;
  emergencyStop: boolean;
  updatedAt: string | null;
  durable: boolean;
};

function connect(env: Env): postgres.Sql | null {
  const url = (env.SUPABASE_DB_URL || env.POSTGRES_URL || env.DATABASE_URL || "").trim();
  if (!url) return null;
  return postgres(url, { max: 1, idle_timeout: 1, connect_timeout: 8, onnotice: () => undefined });
}

export async function loadAlexisSettings(env: Env, userId: string): Promise<AlexisPersistedSettings | null> {
  const sql = connect(env);
  if (!sql) return null;
  try {
    const rows = await sql<Record<string, unknown>[]>`
      select user_id, customer_rules, setup_step, trading_authorized, emergency_stop, updated_at
      from public.alexis_customer_settings
      where user_id = ${userId}
      limit 1
    `;
    const row = rows[0];
    if (!row) {
      return {
        userId,
        customerRules: {},
        setupStep: 1,
        tradingAuthorized: false,
        emergencyStop: true,
        updatedAt: null,
        durable: true,
      };
    }
    return {
      userId: String(row.user_id),
      customerRules: (row.customer_rules as Record<string, unknown>) || {},
      setupStep: Number(row.setup_step) || 1,
      tradingAuthorized: Boolean(row.trading_authorized),
      emergencyStop: row.emergency_stop !== false,
      updatedAt: row.updated_at ? new Date(String(row.updated_at)).toISOString() : null,
      durable: true,
    };
  } catch {
    return null;
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function saveAlexisSettings(
  env: Env,
  input: {
    userId: string;
    customerRules: Record<string, unknown>;
    setupStep: number;
    tradingAuthorized: boolean;
    emergencyStop: boolean;
  },
): Promise<"saved" | "unavailable" | "failed"> {
  const sql = connect(env);
  if (!sql) return "unavailable";
  try {
    await sql`
      insert into public.alexis_customer_settings (
        user_id, customer_rules, setup_step, trading_authorized, emergency_stop, updated_at
      ) values (
        ${input.userId},
        ${sql.json(input.customerRules as never)},
        ${input.setupStep},
        ${input.tradingAuthorized},
        ${input.emergencyStop},
        now()
      )
      on conflict (user_id) do update set
        customer_rules = excluded.customer_rules,
        setup_step = excluded.setup_step,
        trading_authorized = excluded.trading_authorized,
        emergency_stop = excluded.emergency_stop,
        updated_at = now()
    `;
    return "saved";
  } catch {
    return "failed";
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export async function appendAlexisAudit(
  env: Env,
  input: { userId: string; kind: "paper" | "skipped" | "pending_approval" | "blocked_live" | "event"; payload: Record<string, unknown> },
): Promise<"saved" | "unavailable" | "failed"> {
  const sql = connect(env);
  if (!sql) return "unavailable";
  try {
    await sql`
      insert into public.alexis_trade_audit (user_id, payload, kind)
      values (${input.userId}, ${sql.json(input.payload as never)}, ${input.kind})
    `;
    return "saved";
  } catch {
    return "failed";
  } finally {
    await sql.end({ timeout: 2 }).catch(() => undefined);
  }
}

export function persistenceMode(env: Env): "durable-supabase" | "process-local-fallback" {
  const url = (env.SUPABASE_DB_URL || env.POSTGRES_URL || env.DATABASE_URL || "").trim();
  return url ? "durable-supabase" : "process-local-fallback";
}
