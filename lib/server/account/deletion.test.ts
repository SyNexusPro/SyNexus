import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deleteAuthenticatedAccount } from "./deletion.js";

describe("deleteAuthenticatedAccount", () => {
  it("rejects wrong confirmation phrase without calling providers", async () => {
    const result = await deleteAuthenticatedAccount(
      {},
      { userId: "00000000-0000-0000-0000-000000000001", email: "a@b.c", confirmPhrase: "remove" },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "invalid");
  });

  it("rejects empty user", async () => {
    const result = await deleteAuthenticatedAccount({}, { userId: "", email: null, confirmPhrase: "DELETE" });
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "unauthorized");
  });

  it("reports misconfigured when service role is absent", async () => {
    const result = await deleteAuthenticatedAccount(
      { VITE_SUPABASE_URL: "https://example.supabase.co" },
      { userId: "00000000-0000-0000-0000-000000000001", email: "a@b.c", confirmPhrase: "DELETE" },
    );
    assert.equal(result.ok, false);
    if (!result.ok) assert.equal(result.code, "misconfigured");
  });
});
