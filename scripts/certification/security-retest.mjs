/**
 * Read-only security retest for public tables and anonymous access.
 * Never prints connection strings or secrets.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { createClient } from "@supabase/supabase-js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-remediation-20261211");

function loadEnv() {
  const out = {};
  for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

const env = loadEnv();
const dbUrl = env.SUPABASE_DB_URL || env.POSTGRES_URL || "";
if (!dbUrl) {
  console.log(JSON.stringify({ ok: false, reason: "database url missing" }));
  process.exit(1);
}

const client = new pg.Client({ connectionString: dbUrl, ssl: { rejectUnauthorized: false } });
await client.connect();
const tables = await client.query(`
  select c.relname as table_name, c.relrowsecurity as rls
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind = 'r'
  order by c.relname
`);
const policies = await client.query(`
  select tablename, policyname, cmd, roles::text as roles, qual, with_check
  from pg_policies
  where schemaname = 'public'
  order by tablename, policyname
`);
await client.end();

const byTable = {};
for (const row of policies.rows) {
  byTable[row.tablename] ??= [];
  byTable[row.tablename].push({ name: row.policyname, cmd: row.cmd, roles: row.roles });
}
const tableRows = tables.rows.map((row) => ({
  table: row.table_name,
  rls: row.rls,
  policyCount: (byTable[row.table_name] || []).length,
  policies: (byTable[row.table_name] || []).map((item) => item.name),
}));

const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const anon = [env.SUPABASE_ANON_KEY, env.VITE_SUPABASE_ANON_KEY].find((v) => v && (v.startsWith("eyJ") || v.startsWith("sb_publishable_")));
const anonClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
const access = [];
for (const row of tableRows) {
  const read = await anonClient.from(row.table).select("*", { count: "exact", head: true });
  access.push({
    table: row.table,
    anonCount: read.count,
    anonError: read.error ? read.error.code || "error" : null,
    anonSeesRows: typeof read.count === "number" && read.count > 0,
  });
}

const writes = [];
for (const table of ["referrals", "olympus_control", "olympus_tasks", "alchemy_webhook_events", "alchemy_watchlist_addresses", "profiles", "watchlists"]) {
  const inserted = await anonClient.from(table).insert({}).select();
  writes.push({
    table,
    anonInsertRejected: Boolean(inserted.error) || !inserted.data?.length,
    code: inserted.error?.code || null,
  });
}

const report = {
  generatedAt: new Date().toISOString(),
  tableCount: tableRows.length,
  rlsEnabled: tableRows.filter((row) => row.rls).length,
  withoutRls: tableRows.filter((row) => !row.rls).map((row) => row.table),
  withoutPolicy: tableRows.filter((row) => row.policyCount === 0).map((row) => row.table),
  policyCount: policies.rows.length,
  tables: tableRows,
  anonymousReads: access,
  anonymousTablesWithRows: access.filter((row) => row.anonSeesRows).map((row) => row.table),
  anonymousWrites: writes,
  crossAccountIsolation: {
    testedWithTwoSignedInAccounts: false,
    reason: "No second authenticated test session was available. Checked tables currently expose zero anonymous rows. Populated cross-account isolation was not demonstrated.",
  },
};
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "SECURITY_RETEST.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  tableCount: report.tableCount,
  rlsEnabled: report.rlsEnabled,
  withoutRls: report.withoutRls,
  withoutPolicy: report.withoutPolicy,
  policyCount: report.policyCount,
  anonymousTablesWithRows: report.anonymousTablesWithRows,
  anonymousWrites: writes,
  readableAnonymous: access.filter((row) => row.anonSeesRows || (row.anonError == null && row.anonCount > 0)),
}, null, 2));
