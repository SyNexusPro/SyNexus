/**
 * Phase 4 — Futuristic Intelligence Infrastructure regression.
 * Simulation only. Live trading remains hard-off.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { routeAlexisModel } from "./modelRouter.js";
import { rememberAgentFact, recallAgentMemory, clearCustomerAgentMemory } from "./agentMemory.js";
import { recordPaperLesson, summarizeCustomerLearning } from "./learning.js";
import { alexisObservabilitySnapshot } from "./observability.js";
import { liveExecutionPermitted, ALEXIS_LIVE_EXECUTION_HARD_OFF } from "./liveLockdown.js";
import { knowledgeGraphSnapshot } from "../hera/knowledgeGraph.js";

describe("Phase 4 — model routing", () => {
  it("denies live execution tools for every purpose", () => {
    const purposes = [
      "briefing",
      "research",
      "risk_explain",
      "customer_assist",
      "hera_liaison",
      "learning_summary",
    ] as const;
    for (const p of purposes) {
      const d = routeAlexisModel(p, { ALEXIS_LIVE_TRADING_ENABLED: "true" });
      assert.equal(d.mayExecuteLive, false);
      assert.equal(d.simulationOnly, true);
      assert.ok(d.denyTools.includes("sign_transaction"));
      assert.ok(d.denyTools.includes("live_swap"));
    }
  });

  it("routes Alexis assist to Hera tip-of-line chat pin", () => {
    const d = routeAlexisModel("customer_assist", {});
    assert.equal(d.modelHint, "gpt-6.2-sol");
    assert.equal(routeAlexisModel("hera_liaison", { ALEXIS_ASSIST_MODEL: "gpt-6.2-astra" }).modelHint, "gpt-6.2-astra");
  });
});

describe("Phase 4 — agent memory + learning", () => {
  it("isolates memory by customer and never raises risk", async () => {
    const a = `p4-a-${Date.now()}`;
    const b = `p4-b-${Date.now()}`;
    rememberAgentFact({ userId: a, agentId: "D04-W01", kind: "veto", content: "honeypot veto A" });
    rememberAgentFact({ userId: b, agentId: "D04-W01", kind: "veto", content: "honeypot veto B" });
    assert.ok(recallAgentMemory(a).every((m) => m.userId === a));
    assert.ok(recallAgentMemory(b).every((m) => m.userId === b));

    const lesson = await recordPaperLesson({
      env: {},
      userId: a,
      topic: "slippage",
      lesson: "Skipped when estimated slippage exceeded customer max.",
      source: "skip",
    });
    assert.equal(lesson.mayRaiseRisk, false);
    assert.equal(lesson.simulationOnly, true);

    const summary = summarizeCustomerLearning(a);
    assert.ok(summary.count >= 1);
    assert.equal(summary.lockdown.mayExecuteRealFills, false);

    clearCustomerAgentMemory(a);
    assert.equal(recallAgentMemory(a).length, 0);
    assert.ok(recallAgentMemory(b).length >= 1);
  });
});

describe("Phase 4 — observability + KG + lockdown", () => {
  it("observability never arms live workers", () => {
    assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
    assert.equal(liveExecutionPermitted({ TITAN_GATEWAY_LIVE_ENABLED: "true" }), false);
    const obs = alexisObservabilitySnapshot({
      ALEXIS_LIVE_TRADING_ENABLED: "true",
      TITAN_GATEWAY_LIVE_ENABLED: "true",
      ALEXIS_PANTHEON_ENABLED: "true",
    });
    assert.equal(obs.simulationOnly, true);
    assert.equal(obs.lockdown.liveWorkersArmed, false);
    assert.equal(obs.workers.liveWorkersArmed, false);
    assert.ok(obs.sandboxVenues.every((v) => v.liveReady === false));
    assert.equal(obs.legion.tracked, 100);
    const kg = knowledgeGraphSnapshot();
    assert.ok(typeof kg.nodeCount === "number");
    assert.equal(kg.durability, "process-local");
  });
});
