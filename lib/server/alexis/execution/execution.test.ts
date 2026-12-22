import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { DEFAULT_CUSTOMER_RULES } from "../riskEngine.js";
import { executionTotals, planDeskEntry, resetExecutionDeskForTests, settleDeskExit } from "./desk.js";
import { seededRandom, simulateFill } from "./simulate.js";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; resetExecutionDeskForTests(); });

function market(roundTripLossPct: number, feesOk = true) {
  globalThis.fetch = (async (url: string | URL | Request) => {
    const u = new URL(String(url));
    if (!u.pathname.includes("quote")) return feesOk ? Response.json({ result: [{ prioritizationFee: 0 }] }) : new Response("", { status: 500 });
    const amount = Number(u.searchParams.get("amount"));
    const selling = u.searchParams.get("outputMint")!.startsWith("EPjF");
    return Response.json({ outAmount: String(Math.round(selling ? amount * (1 - roundTripLossPct / 100) : amount)), routePlan: [{ swapInfo: { label: "test" } }] });
  }) as typeof fetch;
}
const entry = (more = {}) => planDeskEntry({ asset: "SOL", mint: "So11111111111111111111111111111111111111112", amountSol: 1, solPriceUsd: 100, expectedGrossPct: 5, volScale: 1, tradesToday: 0, rules: DEFAULT_CUSTOMER_RULES, env: {}, random: seededRandom(3), ...more });

describe("execution desk", () => {
  it("prices a trade from quotes and settles gross against net once", async () => {
    market(0.05);
    const out = await entry();
    assert.equal(out.reason, "ok");
    const done = settleDeskExit(out.execution!, seededRandom(4));
    assert.ok(Math.abs(done.totalPct - done.feesPct - done.slippagePct - done.poolPct) < 1e-9);
    assert.ok(done.feesPct >= 0.2 && done.totalPct < 1);
  });
  it("refuses a trade that cannot pay for itself, or whose costs are unknown", async () => {
    market(0.05);
    assert.match((await entry({ expectedGrossPct: 0.4 })).reason, /under 3x/);
    market(0.05, false);
    assert.match((await entry()).reason, /could not be measured/);
    assert.equal(executionTotals().rejected, 2);
  });
  it("never widens past the customer's slippage limit", async () => {
    market(0.05);
    const out = await entry({ volScale: 6, rules: { ...DEFAULT_CUSTOMER_RULES, maxSlippageBps: 12 } });
    assert.equal(out.execution!.settings.toleranceBps, 12);
    assert.equal(out.execution!.settings.maxToleranceBps, 12);
  });
  it("fails more orders when tolerance is tighter, and charges for each attempt", () => {
    const run = (toleranceBps: number) => { const r = seededRandom(9); let failed = 0, fees = 0; for (let i = 0; i < 4_000; i += 1) { const f = simulateFill("entry", { toleranceBps, maxToleranceBps: 50, poolLossPct: 0.02, platformFeeBps: 0, networkPct: 0.01, latePct: 0.1, dropRate: 0.05 }, 1, r); failed += f.failed; fees += f.feesPct; } return { failed, fees }; };
    assert.ok(run(10).failed > run(50).failed * 2);
    assert.ok(run(10).fees > run(50).fees);
  });
});
