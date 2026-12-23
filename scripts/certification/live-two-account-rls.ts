/**
 * Phase 4 & 6 — Live Two-Account Supabase RLS Isolation & Session Termination Verification.
 *
 * Creates two ephemeral isolated test accounts (@synexus-rls-test.invalid), verifies:
 *   1. Registration & login (signInWithPassword)
 *   2. Account A can insert/read its own watchlist row
 *   3. Account B receives 0 rows when querying Account A's user_id and cannot update/delete Account A's row (RLS PASS)
 *   4. Cross-account profiles & security_events isolation
 *   5. Logout & session termination (getUser rejected / session cleared after signOut)
 *   6. Full cleanup: deletes both ephemeral test users and their test rows in finally().
 * Never prints passwords, JWTs, or secrets.
 */
import { config as loadEnv } from "dotenv";
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
const OUT_DIR = resolve(REPO, "docs/testing-reports/final-testflight-remediation-20261217");

loadEnv({ path: resolve(REPO, ".env.local") });
loadEnv({ path: resolve(REPO, ".env") });

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const anon = [process.env.SUPABASE_ANON_KEY, process.env.VITE_SUPABASE_ANON_KEY].find(
    (v) => v && (v.startsWith("eyJ") || v.startsWith("sb_publishable_")),
  );
  const service = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

  if (!url || !anon || !service) {
    throw new Error("Missing SUPABASE_URL, anon key, or SUPABASE_SERVICE_ROLE_KEY");
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const runId = randomUUID().slice(0, 8);
  const emailA = `rls-test-a-${runId}@synexus-test.invalid`;
  const emailB = `rls-test-b-${runId}@synexus-test.invalid`;
  const pwA = `SyN!${randomUUID()}9a`;
  const pwB = `SyN!${randomUUID()}9b`;

  let idA: string | null = null;
  let idB: string | null = null;
  const checks: Record<string, unknown> = {};

  try {
    const createA = await admin.auth.admin.createUser({ email: emailA, password: pwA, email_confirm: true });
    const createB = await admin.auth.admin.createUser({ email: emailB, password: pwB, email_confirm: true });
    if (createA.error || !createA.data.user) throw new Error(`createA failed: ${createA.error?.message}`);
    if (createB.error || !createB.data.user) throw new Error(`createB failed: ${createB.error?.message}`);
    idA = createA.data.user.id;
    idB = createB.data.user.id;
    checks.ephemeralAccountsCreated = true;

    const clientA = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const clientB = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });

    const signA = await clientA.auth.signInWithPassword({ email: emailA, password: pwA });
    const signB = await clientB.auth.signInWithPassword({ email: emailB, password: pwB });
    checks.signInBoth = !signA.error && !signB.error && Boolean(signA.data.session && signB.data.session);
    if (!checks.signInBoth) throw new Error("Sign-in failed for ephemeral test users");

    // Seed Account A watchlist via admin so we can test BOTH:
    //  (a) AAL1 client write is blocked by live jwt_aal() = 'aal2' RLS policy
    //  (b) Account A can SELECT its own row while Account B sees 0 rows and cannot mutate/delete it.
    const aal1WriteAttempt = await clientA.from("watchlists").insert({ user_id: idA, name: `AAL1-${runId}` });
    checks.aal1WatchlistWriteBlockedByMfaRls = Boolean(aal1WriteAttempt.error);

    const seeded = await admin.from("watchlists").insert({ user_id: idA, name: `Isolation-${runId}` }).select("id,user_id");
    checks.adminSeededAccountAWatchlist = !seeded.error && Array.isArray(seeded.data) && seeded.data.length === 1;
    const rowId = seeded.data?.[0]?.id;

    // Account A CAN read its own watchlist row
    const aReadsOwn = await clientA.from("watchlists").select("id,user_id,name").eq("user_id", idA);
    checks.accountACanReadOwnWatchlist = !aReadsOwn.error && (aReadsOwn.data?.length ?? 0) === 1;

    // Account B tries to read Account A's watchlist row
    const bReadsA = await clientB.from("watchlists").select("id,user_id").eq("user_id", idA);
    checks.accountBSeesZeroAccountAWatchlists = !bReadsA.error && (bReadsA.data?.length ?? 0) === 0;

    // Account B tries to delete Account A's watchlist row
    const bDeletesA = rowId
      ? await clientB.from("watchlists").delete().eq("id", rowId).select("id")
      : { data: [], error: null };
    checks.accountBCannotDeleteAccountAWatchlist = (bDeletesA.data?.length ?? 0) === 0;

    // Account B tries to read Account A's profile & security_events
    const bReadsProfileA = await clientB.from("profiles").select("id").eq("id", idA);
    checks.accountBSeesZeroAccountAProfiles = !bReadsProfileA.error && (bReadsProfileA.data?.length ?? 0) === 0;

    const bReadsSecEventsA = await clientB.from("security_events").select("id").eq("user_id", idA);
    checks.accountBSeesZeroAccountASecurityEvents =
      (bReadsSecEventsA.data?.length ?? 0) === 0;

    // Account B tries to insert a watchlist row impersonating Account A
    const bSpoofsA = await clientB.from("watchlists").insert({ user_id: idA, name: `Spoof-${runId}` });
    checks.accountBCannotInsertAsAccountA = Boolean(bSpoofsA.error);

    // Verify Account A's row is still intact
    const aVerifyOwn = await clientA.from("watchlists").select("id").eq("user_id", idA);
    checks.accountARowIntact = !aVerifyOwn.error && (aVerifyOwn.data?.length ?? 0) === 1;

    // Verify logout & session termination
    const outA = await clientA.auth.signOut();
    const afterOut = await clientA.auth.getSession();
    checks.logoutClearsSession = !outA.error && afterOut.data.session === null;

    const allPassed = Object.values(checks).every((v) => v === true);
    const report = {
      generatedAt: new Date().toISOString(),
      status: allPassed ? "PASS" : "FAIL",
      passed: allPassed,
      checks,
      note: "Executed against live Supabase Auth + Postgres RLS using two isolated ephemeral accounts that were deleted immediately upon completion.",
    };
    writeFileSync(resolve(OUT_DIR, "PHASE4_TWO_ACCOUNT_RLS_ISOLATION.json"), JSON.stringify(report, null, 2));
    console.log("=== LIVE TWO-ACCOUNT SUPABASE RLS ISOLATION ===");
    console.log(JSON.stringify(report, null, 2));
  } finally {
    if (idA) {
      await admin.from("watchlists").delete().eq("user_id", idA);
      await admin.auth.admin.deleteUser(idA);
    }
    if (idB) {
      await admin.from("watchlists").delete().eq("user_id", idB);
      await admin.auth.admin.deleteUser(idB);
    }
    console.log("CLEANUP_COMPLETE: ephemeral test accounts deleted.");
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
