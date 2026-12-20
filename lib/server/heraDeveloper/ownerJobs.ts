import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { integrationPresence } from "../owner/integrationStatus.js";
import {
  readOwnerJobsFromDb,
  setOwnerJobsHaltedDb,
  syncOwnerJobToDb,
} from "../owner/heraDirect.js";
import { classifyOwnerCommand, liveTradingMustStayDisabled, type OwnerJobKind } from "./ownerCommand.js";

export type OwnerJobStatus =
  | "queued"
  | "running"
  | "awaiting_approval"
  | "paused"
  | "cancelled"
  | "completed"
  | "failed"
  | "blocked";

export type OwnerJob = {
  id: string;
  ownerUserId: string;
  command: string;
  kind: OwnerJobKind;
  status: OwnerJobStatus;
  progress: string;
  result: string;
  requiresApproval: boolean;
  approvalKind: string;
  createdAt: string;
  updatedAt: string;
  log: { at: string; message: string }[];
};

type StoreFile = {
  halted: boolean;
  jobs: OwnerJob[];
};

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const STORE_DIR = join(ROOT, ".hera-owner-jobs");
const STORE_PATH = join(STORE_DIR, "jobs.json");

function storePath(): string {
  return process.env.HERA_OWNER_JOB_STORE?.trim() || STORE_PATH;
}

function storeDir(): string {
  return dirname(storePath());
}

function nowIso(): string {
  return new Date().toISOString();
}

function readStore(): StoreFile {
  try {
    if (!existsSync(storePath())) return { halted: false, jobs: [] };
    const parsed = JSON.parse(readFileSync(storePath(), "utf8")) as StoreFile;
    return { halted: Boolean(parsed.halted), jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [] };
  } catch {
    return { halted: false, jobs: [] };
  }
}

function writeStore(store: StoreFile): void {
  try {
    mkdirSync(storeDir(), { recursive: true });
    writeFileSync(storePath(), JSON.stringify(store, null, 2));
  } catch {
    /* serverless read-only filesystem: Postgres store handles persistence */
  }
}

function touch(job: OwnerJob, message: string): void {
  job.updatedAt = nowIso();
  job.progress = message;
  job.log.push({ at: job.updatedAt, message: message.slice(0, 500) });
  if (job.log.length > 80) job.log = job.log.slice(-80);
}

function saveJob(job: OwnerJob, env?: Record<string, string | undefined>): void {
  const store = readStore();
  const index = store.jobs.findIndex((item) => item.id === job.id);
  if (index >= 0) store.jobs[index] = job;
  else store.jobs.unshift(job);
  store.jobs = store.jobs.slice(0, 100);
  writeStore(store);
  if (env) {
    void syncOwnerJobToDb(env, job).catch(() => undefined);
  }
}

export function listOwnerJobs(ownerUserId?: string): { halted: boolean; jobs: OwnerJob[] } {
  const store = readStore();
  const jobs = ownerUserId ? store.jobs.filter((job) => job.ownerUserId === ownerUserId) : store.jobs;
  return { halted: store.halted, jobs };
}

export async function listOwnerJobsSynced(
  env: Record<string, string | undefined>,
  ownerUserId?: string,
): Promise<{ halted: boolean; jobs: OwnerJob[] }> {
  const local = listOwnerJobs(ownerUserId);
  const remote = await readOwnerJobsFromDb(env, ownerUserId).catch(() => null);
  if (!remote) return local;
  const byId = new Map<string, OwnerJob>();
  for (const item of remote.jobs) {
    byId.set(item.id, item as OwnerJob);
  }
  for (const item of local.jobs) {
    const existing = byId.get(item.id);
    if (!existing || Date.parse(item.updatedAt) > Date.parse(existing.updatedAt)) {
      byId.set(item.id, item);
    }
  }
  const merged = [...byId.values()].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt)).slice(0, 50);
  return { halted: remote.halted || local.halted, jobs: merged };
}

export function getOwnerJob(id: string): OwnerJob | null {
  return readStore().jobs.find((job) => job.id === id) ?? null;
}

function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env });
    let output = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
    }, timeoutMs);
    child.stdout.on("data", (chunk) => {
      output += String(chunk);
      if (output.length > 8000) output = output.slice(-8000);
    });
    child.stderr.on("data", (chunk) => {
      output += String(chunk);
      if (output.length > 8000) output = output.slice(-8000);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({ code: code ?? 1, output: output.slice(-4000) });
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      resolve({ code: 1, output: error.message });
    });
  });
}

async function executeJob(job: OwnerJob, env: Record<string, string | undefined>): Promise<void> {
  const store = readStore();
  if (store.halted) {
    job.status = "paused";
    touch(job, "Emergency stop is active. The job is paused.");
    saveJob(job, env);
    return;
  }
  if (job.status === "paused" || job.status === "cancelled" || job.status === "awaiting_approval") return;

  job.status = "running";
  touch(job, "Hera started this assignment on the server.");
  saveJob(job, env);

  if (!liveTradingMustStayDisabled(env)) {
    job.status = "blocked";
    job.result = "Live trading flags are not all disabled. No development action was taken.";
    touch(job, job.result);
    saveJob(job, env);
    return;
  }

  try {
    if (job.kind === "diagnostics" || job.kind === "health" || job.kind === "integrations" || job.kind === "performance") {
      const rows = integrationPresence(env);
      const configured = rows.filter((row) => row.configured).map((row) => row.service);
      const missing = rows.filter((row) => row.required && !row.configured).map((row) => row.service);
      const sha = await runCommand("git", ["rev-parse", "--short", "HEAD"], ROOT, 15000);
      const branch = await runCommand("git", ["rev-parse", "--abbrev-ref", "HEAD"], ROOT, 15000);
      job.result = [
        `Branch ${branch.output.trim() || "unknown"} at ${sha.output.trim() || "unknown"}.`,
        `Configured services: ${configured.join(", ") || "none"}.`,
        missing.length ? `Missing required services: ${missing.join(", ")}.` : "Required integration names are present.",
        "Secret values were not read into this report.",
        "Live trading remains disabled.",
      ].join(" ");
      job.status = "completed";
      touch(job, "Diagnostics finished.");
      saveJob(job, env);
      return;
    }

    if (job.kind === "tests" || job.kind === "security_review") {
      touch(job, "Running the Hera developer policy tests.");
      saveJob(job, env);
      const tests = await runCommand(
        process.execPath,
        ["--import", "tsx", "--test", "--test-concurrency=1", "lib/server/heraDeveloper/policy.test.ts", "lib/server/heraDeveloper/ownerCommand.test.ts"],
        ROOT,
        120000,
        { ...process.env, HERA_OWNER_JOB_STORE: join(STORE_DIR, "isolated-test-jobs.json") },
      );
      const passed = tests.code === 0;
      job.status = passed ? "completed" : "failed";
      job.result = `${passed ? "Tests passed." : "Tests failed."} ${tests.output.replace(/\s+/g, " ").trim().slice(0, 1200)}`;
      touch(job, passed ? "Automated tests finished." : "Automated tests reported a failure.");
      saveJob(job, env);
      return;
    }

    if (job.kind === "agents" || job.kind === "progress") {
      const open = readStore().jobs.filter((item) => !["completed", "cancelled", "failed"].includes(item.status));
      job.result = open.length
        ? open.map((item) => `${item.kind}: ${item.status} — ${item.progress}`).join(" | ")
        : "No development assignments are open.";
      job.status = "completed";
      touch(job, "Progress report recorded.");
      saveJob(job, env);
      return;
    }

    if (job.kind === "prepare_android" || job.kind === "prepare_ios" || job.kind === "prepare_deploy") {
      job.status = job.requiresApproval && job.kind === "prepare_deploy" ? "awaiting_approval" : "completed";
      job.result =
        job.kind === "prepare_android"
          ? "Android preparation is recorded. The installable Hera APK is built separately and is not published."
          : job.kind === "prepare_ios"
            ? "Apple build preparation is recorded. Nothing was submitted to TestFlight."
            : "Release preparation is waiting for owner approval. Production was not deployed.";
      touch(job, job.result);
      saveJob(job, env);
      return;
    }

    if (job.kind === "develop" || job.kind === "repair" || job.kind === "ui_change") {
      touch(job, "Creating a protected worktree so the authoritative repository stays unchanged.");
      saveJob(job, env);
      const worktree = join(ROOT, ".hera-worktrees", job.id);
      mkdirSync(dirname(worktree), { recursive: true });
      const branch = `hera/job-${job.id.slice(0, 8)}`;
      const created = await runCommand("git", ["worktree", "add", "-b", branch, worktree, "HEAD"], ROOT, 60000);
      if (created.code !== 0 && !existsSync(worktree)) {
        job.status = "failed";
        job.result = `The protected worktree could not be created. ${created.output.slice(0, 400)}`;
        touch(job, job.result);
        saveJob(job, env);
        return;
      }
      const checkpoint = await runCommand("git", ["rev-parse", "HEAD"], worktree, 15000);
      job.status = "awaiting_approval";
      job.requiresApproval = true;
      job.approvalKind = "merge_worktree";
      job.result = `Protected worktree ready on ${branch} at ${checkpoint.output.trim()}. No files in the authoritative tree were changed. Approval is required before any merge. Production was not deployed.`;
      touch(job, "Worktree prepared and waiting for owner review.");
      saveJob(job, env);
      return;
    }

    if (job.kind === "unknown") {
      job.status = "blocked";
      job.result = "Hera recorded the message. It was not treated as a development command.";
      touch(job, job.result);
      saveJob(job, env);
      return;
    }

    job.status = "awaiting_approval";
    job.result = "This action is waiting for owner approval. Nothing protected was changed.";
    touch(job, job.result);
    saveJob(job, env);
  } catch (error) {
    job.status = "failed";
    job.result = error instanceof Error ? error.message : "The job failed.";
    touch(job, job.result);
    saveJob(job, env);
  }
}

export async function createOwnerJob(
  ownerUserId: string,
  command: string,
  env: Record<string, string | undefined>,
): Promise<OwnerJob> {
  const plan = classifyOwnerCommand(command);
  const created = nowIso();
  const job: OwnerJob = {
    id: randomUUID(),
    ownerUserId,
    command: command.slice(0, 500),
    kind: plan.kind,
    status: plan.blockedReason ? "blocked" : plan.requiresApproval ? "awaiting_approval" : "queued",
    progress: plan.summary,
    result: plan.blockedReason ?? "",
    requiresApproval: plan.requiresApproval,
    approvalKind: plan.approvalKind,
    createdAt: created,
    updatedAt: created,
    log: [{ at: created, message: plan.summary }],
  };
  saveJob(job, env);
  if (job.status === "queued") {
    await executeJob(job, env);
  }
  return getOwnerJob(job.id) ?? job;
}

export async function decideOwnerJob(
  id: string,
  action: "approve" | "reject" | "pause" | "cancel",
  env: Record<string, string | undefined>,
): Promise<OwnerJob | null> {
  let job = getOwnerJob(id);
  if (!job) {
    const remote = await readOwnerJobsFromDb(env).catch(() => null);
    job = (remote?.jobs.find((item) => item.id === id) as OwnerJob | undefined) ?? null;
  }
  if (!job) return null;
  if (action === "pause") {
    job.status = "paused";
    touch(job, "Owner paused this job.");
    saveJob(job, env);
    return job;
  }
  if (action === "cancel" || action === "reject") {
    job.status = "cancelled";
    touch(job, action === "reject" ? "Owner rejected this job." : "Owner cancelled this job.");
    saveJob(job, env);
    return job;
  }
  if (job.kind === "live_trading") {
    job.status = "blocked";
    job.result = "Live trading stays disabled. Approval cannot enable it.";
    touch(job, job.result);
    saveJob(job, env);
    return job;
  }
  if (job.kind === "production_deploy" || job.kind === "delete_files" || job.kind === "production_migration" || job.kind === "financial") {
    job.status = "blocked";
    job.result = "Approval was recorded, and the protected action was not executed. Production, deletion, migrations, and financial actions stay stopped.";
    touch(job, job.result);
    saveJob(job, env);
    return job;
  }
  job.status = "queued";
  job.requiresApproval = false;
  touch(job, "Owner approved this job.");
  saveJob(job, env);
  await executeJob(job, env);
  return getOwnerJob(id) ?? job;
}

export function emergencyStopOwnerJobs(env?: Record<string, string | undefined>): { halted: true; paused: number } {
  const store = readStore();
  store.halted = true;
  let paused = 0;
  for (const job of store.jobs) {
    if (job.status === "queued" || job.status === "running" || job.status === "awaiting_approval") {
      job.status = "paused";
      touch(job, "Emergency stop paused this job.");
      if (env) void syncOwnerJobToDb(env, job).catch(() => undefined);
      paused += 1;
    }
  }
  writeStore(store);
  if (env) void setOwnerJobsHaltedDb(env, true).catch(() => undefined);
  return { halted: true, paused };
}

export function resumeOwnerJobs(env?: Record<string, string | undefined>): { halted: false } {
  const store = readStore();
  store.halted = false;
  writeStore(store);
  if (env) void setOwnerJobsHaltedDb(env, false).catch(() => undefined);
  return { halted: false };
}

export async function advanceOwnerJobs(env: Record<string, string | undefined>): Promise<number> {
  const store = readStore();
  if (store.halted) return 0;
  const pending = store.jobs.filter((job) => job.status === "queued");
  for (const job of pending) {
    await executeJob(job, env);
  }
  return pending.length;
}

export function ownerJobStorePath(): string {
  return storePath();
}
