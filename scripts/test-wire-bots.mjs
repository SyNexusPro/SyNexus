#!/usr/bin/env node
/**
 * Exercise all five Wire bots: collect live leads, publish via SQL RPC, verify dedupe.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(path) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(resolve(process.cwd(), ".env.local"));
loadEnvFile(resolve(process.cwd(), ".env"));

const dbUrl = process.env.SUPABASE_DB_URL?.trim();
const supabaseUrl = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
const serviceKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || "").trim();

if (!dbUrl) {
  console.error("SUPABASE_DB_URL is missing.");
  process.exit(1);
}

const { collectWireCandidates } = await import("../lib/server/wire/sources.ts");
const { WIRE_BOTS } = await import("../lib/server/wire/bots.ts");

const sql = postgres(dbUrl, { max: 1, idle_timeout: 5, connect_timeout: 20 });
const report = {
  candidatesByBot: {},
  posted: [],
  dedupe: {},
  serviceRoleRpc: null,
  feedRows: 0,
  duplicateFingerprints: 0,
  errors: [],
};

try {
  const candidates = await collectWireCandidates(fetch);
  for (const bot of WIRE_BOTS) {
    report.candidatesByBot[bot.slug] = candidates.filter((c) => c.bot === bot.slug).length;
  }

  // Ensure every bot gets at least one synthetic candidate so all five publish paths are tested.
  const ensured = [...candidates];
  for (const bot of WIRE_BOTS) {
    if (!ensured.some((c) => c.bot === bot.slug)) {
      ensured.push({
        bot: bot.slug,
        body: `${bot.displayName} desk check ${new Date().toISOString()} — synthetic probe, not advice.`,
        tags: ["wire", "desk"],
        fingerprint: `probe:${bot.slug}:${Date.now()}`,
      });
    }
  }

  const seenBots = new Set();
  for (const candidate of ensured) {
    if (seenBots.has(candidate.bot)) continue;
    seenBots.add(candidate.bot);
    const rows = await sql`
      select public.publish_wire_update(
        ${candidate.bot},
        ${candidate.body},
        ${candidate.tags}::text[],
        ${candidate.fingerprint},
        ${candidate.sourceUrl ?? null}
      ) as id
    `;
    const id = rows[0]?.id ?? null;
    report.posted.push({ bot: candidate.bot, id, fingerprint: candidate.fingerprint });

    const again = await sql`
      select public.publish_wire_update(
        ${candidate.bot},
        ${candidate.body},
        ${candidate.tags}::text[],
        ${candidate.fingerprint},
        ${candidate.sourceUrl ?? null}
      ) as id
    `;
    report.dedupe[candidate.bot] = again[0]?.id == null ? "skipped_duplicate" : "UNEXPECTED_REINSERT";
  }

  const dups = await sql`
    select fingerprint, count(*)::int as n
    from public.community_wire_items
    group by fingerprint
    having count(*) > 1
  `;
  report.duplicateFingerprints = dups.length;

  const feed = await sql`
    select bot_slug, left(body, 80) as preview, created_at
    from public.community_wire_items
    where status = 'published'
    order by created_at desc
    limit 10
  `;
  report.feedRows = feed.length;
  report.latest = feed;

  if (supabaseUrl && serviceKey.length > 20) {
    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const probeFp = `rpc-probe:${Date.now()}`;
    const { data, error } = await admin.rpc("publish_wire_update", {
      p_bot_slug: "pulse-wire",
      p_body: "Service-role RPC probe for The Wire.",
      p_tags: ["wire"],
      p_fingerprint: probeFp,
      p_source_url: null,
    });
    report.serviceRoleRpc = error
      ? { ok: false, error: error.message }
      : { ok: true, id: data };
  } else {
    report.serviceRoleRpc = {
      ok: false,
      error: "Local SUPABASE_SERVICE_ROLE_KEY is missing or not a usable key (expected JWT or sb_secret).",
    };
  }

  console.log(JSON.stringify(report, null, 2));
  if (report.duplicateFingerprints > 0 || Object.values(report.dedupe).some((v) => v !== "skipped_duplicate")) {
    process.exitCode = 1;
  }
  if (report.posted.length !== 5 || report.posted.some((p) => !p.id)) {
    process.exitCode = 1;
  }
} catch (err) {
  console.error("Wire bot test failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
