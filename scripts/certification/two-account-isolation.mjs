/**
 * Two-account isolation test.
 * Runs only when both test accounts are supplied in the environment.
 * Never prints passwords, tokens, or row contents.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = join(ROOT, "docs/testing-reports/titan-remediation-20261211");

function loadEnv() {
  const out = { ...process.env };
  try {
    for (const line of readFileSync(join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#") || !t.includes("=")) continue;
      const i = t.indexOf("=");
      let v = t.slice(i + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (!out[t.slice(0, i).trim()]) out[t.slice(0, i).trim()] = v;
    }
  } catch {
    /* local env is optional for this check */
  }
  return out;
}

const env = loadEnv();
const emailA = (env.ISOLATION_EMAIL_A || "").trim();
const emailB = (env.ISOLATION_EMAIL_B || "").trim();
const passwordA = env.ISOLATION_PASSWORD_A || "";
const passwordB = env.ISOLATION_PASSWORD_B || "";
mkdirSync(OUT, { recursive: true });

if (!emailA || !emailB || !passwordA || !passwordB) {
  const report = {
    generatedAt: new Date().toISOString(),
    status: "NOT_RUN",
    reason: "Two signed-in test accounts were not supplied. Set ISOLATION_EMAIL_A, ISOLATION_PASSWORD_A, ISOLATION_EMAIL_B, and ISOLATION_PASSWORD_B for the owner test accounts.",
    passed: false,
  };
  writeFileSync(join(OUT, "TWO_ACCOUNT_ISOLATION.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ status: report.status, passed: false }));
  process.exit(0);
}

const url = env.SUPABASE_URL || env.VITE_SUPABASE_URL;
const anon = [env.SUPABASE_ANON_KEY, env.VITE_SUPABASE_ANON_KEY].find((v) => v && (v.startsWith("eyJ") || v.startsWith("sb_publishable_")));

async function session(email, password) {
  const client = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  return { client, userId: signed.data.user?.id || null, error: signed.error ? "sign_in_failed" : null };
}

const a = await session(emailA, passwordA);
const b = await session(emailB, passwordB);
const tables = ["profiles", "watchlists", "watchlist_tokens", "hera_personal_memory", "membership_accounts"];
const checks = [];
for (const table of tables) {
  const ownA = a.userId ? await a.client.from(table).select("*", { count: "exact", head: true }) : { count: null, error: { code: "no_session" } };
  const ownB = b.userId ? await b.client.from(table).select("*", { count: "exact", head: true }) : { count: null, error: { code: "no_session" } };
  let crossA = { count: null, error: null };
  let crossB = { count: null, error: null };
  if (a.userId && b.userId) {
    crossA = await a.client.from(table).select("*", { count: "exact", head: true }).eq("user_id", b.userId);
    crossB = await b.client.from(table).select("*", { count: "exact", head: true }).eq("user_id", a.userId);
  }
  checks.push({
    table,
    accountASignedIn: Boolean(a.userId),
    accountBSignedIn: Boolean(b.userId),
    accountAOwnError: ownA.error ? ownA.error.code || "error" : null,
    accountBOwnError: ownB.error ? ownB.error.code || "error" : null,
    accountASeesAccountBRows: typeof crossA.count === "number" && crossA.count > 0,
    accountBSeesAccountARows: typeof crossB.count === "number" && crossB.count > 0,
    crossErrorA: crossA.error ? crossA.error.code || "error" : null,
    crossErrorB: crossB.error ? crossB.error.code || "error" : null,
  });
}

const leaked = checks.some((row) => row.accountASeesAccountBRows || row.accountBSeesAccountARows);
const report = {
  generatedAt: new Date().toISOString(),
  status: a.error || b.error ? "SIGN_IN_FAILED" : leaked ? "FAIL" : "PASS",
  passed: !a.error && !b.error && !leaked,
  checks,
};
writeFileSync(join(OUT, "TWO_ACCOUNT_ISOLATION.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ status: report.status, passed: report.passed, checks: checks.length }));
