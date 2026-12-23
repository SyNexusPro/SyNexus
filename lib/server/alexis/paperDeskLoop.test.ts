import assert from "node:assert/strict";
import test from "node:test";
import { ALEXIS_LIVE_EXECUTION_HARD_OFF } from "./liveLockdown.js";
import { controlAlexisSession, listRunningAlexisSessions } from "./sessions.js";
import { resetTeamLearningForTests, teamLearningSnapshot } from "./teamLearningStore.js";
import { resetPaperPositionsForTests } from "./division/paperPositions.js";
import { resetSpotterForTests } from "./division/spotterMonitor.js";
import {
  isSuspiciousWhaleSignal,
  paperDeskLoopStatus,
  runAlexisPaperDeskCycle,
  startAlexisPaperDeskInterval,
  stopAlexisPaperDeskInterval,
} from "./paperDeskLoop.js";
import { drainAlexisJobs, enqueueAlexisJob, processNextLocalJob } from "./jobQueue.js";

test("live hard-off stays engaged for paper desk", () => {
  assert.equal(ALEXIS_LIVE_EXECUTION_HARD_OFF, true);
});

test("starting a session marks it running for the background desk", () => {
  const session = controlAlexisSession("desk-user-1", "start", {}, "owner");
  assert.equal(session.status, "running");
  assert.ok(listRunningAlexisSessions().some((s) => s.userId === "desk-user-1"));
  controlAlexisSession("desk-user-1", "stop", {}, "owner");
});

test("job queue processes paper_desk_cycle without live execution", async () => {
  resetTeamLearningForTests();
  resetPaperPositionsForTests();
  resetSpotterForTests();
  stopAlexisPaperDeskInterval();
  // Force process-local queue so processNextLocalJob can drain it (Postgres path is separate).
  const env = {
    ...process.env,
    SUPABASE_DB_URL: "",
    POSTGRES_URL: "",
    DATABASE_URL: "",
  };
  const enqueued = await enqueueAlexisJob(env, {
    userId: "desk-user-2",
    kind: "heartbeat",
    payload: { simulationOnly: true },
  });
  assert.equal(enqueued.ok, true, enqueued.ok ? undefined : enqueued.error);
  assert.equal(enqueued.ok && enqueued.backend, "process-local");
  const job = await processNextLocalJob(env);
  assert.ok(job);
  assert.equal(job!.status, "done");
  assert.equal(job!.result?.liveTrading, false);
});

test("paper desk cycle is simulation-only and updates team learning counters", async () => {
  resetTeamLearningForTests();
  resetPaperPositionsForTests();
  resetSpotterForTests();
  stopAlexisPaperDeskInterval();
  controlAlexisSession("desk-user-3", "start", {}, "owner");
  const before = teamLearningSnapshot().cycles;
  // Avoid network: cycle will still run spotter; allow soft failure paths.
  const report = await runAlexisPaperDeskCycle({
    ...process.env,
    // Force providers to fail soft without inventing fills.
    HELIUS_API_KEY: "",
    BIRDEYE_API_KEY: "",
  });
  assert.equal(report.ok, true);
  assert.equal(report.simulationOnly, true);
  assert.equal(report.liveTrading, false);
  assert.equal(report.liveHardOff, true);
  assert.ok(teamLearningSnapshot().cycles >= before);
  assert.equal(teamLearningSnapshot().liveTrading, false);
  controlAlexisSession("desk-user-3", "stop", {}, "owner");
  stopAlexisPaperDeskInterval();
});

test("desk interval can arm and stop without enabling live trading", () => {
  stopAlexisPaperDeskInterval();
  const armed = startAlexisPaperDeskInterval({ ALEXIS_PAPER_DESK_INTERVAL_MS: "60000" }, 60_000);
  assert.equal(armed.intervalArmed, true);
  assert.equal(armed.liveTrading, false);
  const stopped = stopAlexisPaperDeskInterval();
  assert.equal(stopped.intervalArmed, false);
  assert.equal(paperDeskLoopStatus().simulationOnly, true);
});

test("drainAlexisJobs processes queued heartbeats", async () => {
  await enqueueAlexisJob({}, { kind: "heartbeat", payload: {} });
  await enqueueAlexisJob({}, { kind: "risk_recompute", payload: {} });
  const drained = await drainAlexisJobs({}, 5);
  assert.ok(drained.processed >= 1);
});

test("neutral mint-activity disclaimer is not a whale exit signal", () => {
  assert.equal(
    isSuspiciousWhaleSignal("Recent mint activity signatures=8. This is activity, not a named whale identity."),
    false,
  );
  assert.equal(isSuspiciousWhaleSignal("Whale wallet moved 20% of supply."), true);
  assert.equal(isSuspiciousWhaleSignal("Top-10 holder concentration is 82%."), true);
  assert.equal(isSuspiciousWhaleSignal("Unusual volume relative to measured liquidity."), false);
});
