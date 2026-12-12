import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildSentinelMonitor } from "./sentinelMonitor.js";

describe("sentinelMonitor", () => {
  it("returns operational lanes with LIVE/DEGRADED/UNAVAILABLE labels", async () => {
    const fetchImpl: typeof fetch = async (input, init) => {
      const url = String(input);
      if (url.includes("gopluslabs") || url.includes("coingecko")) {
        return new Response(JSON.stringify({ code: 1, result: {} }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (url.includes("mainnet-beta.solana.com")) {
        return new Response(JSON.stringify({ jsonrpc: "2.0", result: "ok", id: 1 }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      // pulse board may call several hosts — fail closed to DEGRADED/UNAVAILABLE without throwing
      return new Response("{}", { status: 200, headers: { "content-type": "application/json" } });
    };

    const snap = await buildSentinelMonitor({}, fetchImpl);
    assert.ok(snap.lanes.length >= 6);
    const ids = snap.lanes.map((l) => l.id);
    assert.deepEqual(ids.sort(), ["aegis", "cipher", "commander", "helix", "leviathan", "pulse"].sort());
    for (const lane of snap.lanes) {
      assert.ok(["LIVE", "DEGRADED", "UNAVAILABLE", "IDLE"].includes(lane.status));
      assert.equal(lane.syntheticUiAllowed, true);
    }
    const aegis = snap.lanes.find((l) => l.id === "aegis");
    assert.equal(aegis?.status, "LIVE");
    const leviathan = snap.lanes.find((l) => l.id === "leviathan");
    assert.equal(leviathan?.status, "LIVE");
  });
});
