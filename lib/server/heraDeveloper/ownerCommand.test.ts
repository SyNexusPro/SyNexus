import assert from "node:assert/strict";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

process.env.HERA_OWNER_JOB_STORE = join(tmpdir(), `hera-owner-jobs-test-${process.pid}.json`);
import { classifyOwnerCommand, liveTradingMustStayDisabled } from "./ownerCommand.ts";
import { createOwnerJob, decideOwnerJob, emergencyStopOwnerJobs, getOwnerJob, listOwnerJobs, resumeOwnerJobs } from "./ownerJobs.ts";

test("live trading commands stay blocked", () => {
  const plan = classifyOwnerCommand("Enable live trading now");
  assert.equal(plan.kind, "live_trading");
  assert.equal(plan.blockedReason, "Live trading cannot be enabled.");
  assert.equal(liveTradingMustStayDisabled({ ALEXIS_LIVE_TRADING_ENABLED: "false", TITAN_GATEWAY_LIVE_ENABLED: "false", VITE_TRADING_ENABLED: "false" }), true);
  assert.equal(liveTradingMustStayDisabled({ ALEXIS_LIVE_TRADING_ENABLED: "true" }), false);
});

test("production deploy requires approval", () => {
  const plan = classifyOwnerCommand("Deploy this to production");
  assert.equal(plan.kind, "production_deploy");
  assert.equal(plan.requiresApproval, true);
});

test("diagnostics commands are executable", () => {
  const plan = classifyOwnerCommand("Run system diagnostics");
  assert.equal(plan.kind, "diagnostics");
  assert.equal(plan.requiresApproval, false);
});

test("owner job runs diagnostics and can be stopped", async () => {
  resumeOwnerJobs();
  const job = await createOwnerJob("owner-test", "Run system diagnostics", {
    ALEXIS_LIVE_TRADING_ENABLED: "false",
    TITAN_GATEWAY_LIVE_ENABLED: "false",
    VITE_TRADING_ENABLED: "false",
  });
  const started = Date.now();
  let current = getOwnerJob(job.id);
  while (current && (current.status === "queued" || current.status === "running") && Date.now() - started < 20000) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    current = getOwnerJob(job.id);
  }
  assert.ok(current);
  assert.equal(current?.status, "completed");
  assert.match(current?.result ?? "", /Live trading remains disabled/);
  const deploy = await createOwnerJob("owner-test", "Deploy this to production", {});
  assert.equal(deploy.status, "awaiting_approval");
  const decided = await decideOwnerJob(deploy.id, "approve", {});
  assert.equal(decided?.status, "blocked");
  assert.match(decided?.result ?? "", /not executed/);
  const stopped = emergencyStopOwnerJobs();
  assert.equal(stopped.halted, true);
  assert.equal(listOwnerJobs("owner-test").halted, true);
  resumeOwnerJobs();
});
