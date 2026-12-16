import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function readMigration(name: string): string {
  return readFileSync(join(root, "supabase/migrations", name), "utf8");
}

describe("customer isolation RLS policies (static)", () => {
  const sql = readMigration("20261216_mfa_aal2_rls_hardening.sql");

  test("watchlists and profiles bind rows to auth.uid()", () => {
    assert.match(sql, /auth\.uid\(\)\s*=\s*user_id/);
    assert.match(sql, /auth\.uid\(\)\s*=\s*id/);
    assert.match(sql, /enable row level security/);
  });

  test("sensitive writes require jwt_aal = aal2", () => {
    assert.match(sql, /jwt_aal\(\)\s*=\s*''aal2''/);
    assert.match(sql, /create or replace function public\.jwt_aal/);
  });

  test("security_events are own-row only and not client-mutable", () => {
    assert.match(sql, /security_events_select_own/);
    assert.match(sql, /security_events_no_client_mutate/);
    assert.match(sql, /security_events_no_client_delete/);
  });

  test("rollback migration exists and does not drop jwt_aal", () => {
    const rollback = readMigration("20261216_mfa_aal2_rls_hardening_rollback.sql");
    assert.match(rollback, /Rollback/);
    assert.doesNotMatch(rollback, /drop function.*jwt_aal/i);
  });
});
