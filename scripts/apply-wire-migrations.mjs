#!/usr/bin/env node
/**
 * Apply Wire/Stories community migrations with SUPABASE_DB_URL.
 * Does not print connection strings or secrets.
 */
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import postgres from "postgres";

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
if (!dbUrl) {
  console.error("SUPABASE_DB_URL is missing.");
  process.exit(1);
}

const files = [
  "supabase/migrations/202611260002_community_stories_media.sql",
  "supabase/migrations/202611260003_community_wire_desk.sql",
];

const sql = postgres(dbUrl, { max: 1, idle_timeout: 5, connect_timeout: 20 });

try {
  for (const file of files) {
    const body = readFileSync(resolve(process.cwd(), file), "utf8");
    process.stdout.write(`Applying ${file}... `);
    await sql.unsafe(body);
    console.log("ok");
  }

  const bots = await sql`
    select slug, display_name, handle from public.community_wire_bots order by slug
  `;
  const grants = await sql`
    select grantee, privilege_type
    from information_schema.routine_privileges
    where specific_schema = 'public'
      and routine_name = 'publish_wire_update'
  `;
  const rls = await sql`
    select c.relname as table, c.relrowsecurity as rls
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname in ('community_wire_bots', 'community_wire_items')
    order by 1
  `;
  const policies = await sql`
    select tablename, policyname, cmd
    from pg_policies
    where schemaname = 'public'
      and tablename in ('community_wire_bots', 'community_wire_items')
    order by 1, 2
  `;

  console.log(
    JSON.stringify(
      {
        bots: bots.map((b) => ({ slug: b.slug, name: b.display_name, handle: b.handle })),
        botCount: bots.length,
        publishGrants: grants,
        rls,
        policies,
      },
      null,
      2,
    ),
  );
} catch (err) {
  console.error("Migration failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await sql.end({ timeout: 5 });
}
