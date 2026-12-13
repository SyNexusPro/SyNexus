import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadAlexisSettings, persistenceMode, saveAlexisSettings } from "./persistence.js";

describe("alexis persistence", () => {
  it("reports process-local fallback when DB URL is absent", () => {
    assert.equal(persistenceMode({}), "process-local-fallback");
  });

  it("reports durable mode when DATABASE_URL is set (without requiring a live connection for mode)", () => {
    assert.equal(persistenceMode({ DATABASE_URL: "postgres://example.invalid/db" }), "durable-supabase");
  });

  it("returns unavailable save when DB is missing", async () => {
    const result = await saveAlexisSettings(
      {},
      {
        userId: "00000000-0000-0000-0000-000000000001",
        customerRules: {},
        setupStep: 1,
        tradingAuthorized: false,
        emergencyStop: true,
      },
    );
    assert.equal(result, "unavailable");
  });

  it("returns null load when DB is missing", async () => {
    const row = await loadAlexisSettings({}, "00000000-0000-0000-0000-000000000001");
    assert.equal(row, null);
  });
});
