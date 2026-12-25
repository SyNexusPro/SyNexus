#!/usr/bin/env node
/**
 * Workspace identity gate.
 *
 * Local Cursor / owner machine (strict):
 *   - cwd and git toplevel must be /Users/chrisdebates/SyNexus
 *   - origin must be SyNexusPro/SyNexus
 *   - exactly one worktree
 *   - ALEXIS_LIVE_EXECUTION_HARD_OFF = true
 *
 * CI / Vercel / remote builders (portable):
 *   - skip absolute local path + worktree uniqueness
 *   - still require live hard-off
 *   - when git is available, require SyNexusPro/SyNexus origin (or GitHub repo env)
 *   - refuse known recovery/checkpoint path fragments
 *
 * Set SYNEXUS_WORKSPACE_IDENTITY=strict|portable to force a mode.
 * Does not print secrets. Does not mutate git.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { resolve } from "node:path";

const CANONICAL_ROOT = "/Users/chrisdebates/SyNexus";
const CANONICAL_REMOTE_NEEDLES = [
  "github.com/SyNexusPro/SyNexus",
  "github.com:SyNexusPro/SyNexus",
];

const FORBIDDEN_PATH_FRAGMENTS = [
  "SyNexus-Recovery-",
  "SyNexus-Baseline-",
  "SyNexus-Checkpoint-",
  "SyNexus-Complete-Backup",
  "/.cursor/worktrees/",
  "/cursor/worktrees/",
];

function fail(message) {
  console.error(`[workspace-identity] FAIL: ${message}`);
  process.exit(1);
}

function ok(message) {
  console.log(`[workspace-identity] OK: ${message}`);
}

function resolveRoot() {
  const cwd = process.cwd();
  try {
    return realpathSync(cwd);
  } catch {
    return resolve(cwd);
  }
}

function git(cmd) {
  try {
    return execSync(cmd, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

function looksLikeRemoteBuilderPath(rootPath) {
  // Defense in depth: even if a caller clears CI env vars, never require the
  // owner Mac absolute path on GitHub Actions / Vercel checkout roots.
  return (
    rootPath.includes("/home/runner/work/") ||
    rootPath.includes("/home/runner/_work/") ||
    rootPath.startsWith("/vercel/") ||
    /\/actions-runner\//.test(rootPath)
  );
}

function detectPortableMode(rootPath) {
  const forced = String(process.env.SYNEXUS_WORKSPACE_IDENTITY || "").trim().toLowerCase();
  // Strict is honored only on the owner Mac canonical tree — never on remote builders.
  if (forced === "strict" && !looksLikeRemoteBuilderPath(rootPath)) return false;
  if (forced === "portable") return true;
  if (process.env.CI === "true" || process.env.GITHUB_ACTIONS === "true") return true;
  if (process.env.VERCEL === "1" || process.env.VERCEL === "true") return true;
  if (process.env.VERCEL_ENV) return true;
  if (looksLikeRemoteBuilderPath(rootPath)) return true;
  return false;
}

const root = resolveRoot();
const portable = detectPortableMode(root);

for (const fragment of FORBIDDEN_PATH_FRAGMENTS) {
  if (root.includes(fragment)) {
    fail(`path looks like a recovery/checkpoint/worktree clone (${fragment})`);
  }
}

const hardOffPath = resolve(root, "lib/server/alexis/liveLockdown.ts");
if (!existsSync(hardOffPath)) fail("liveLockdown.ts missing");
const lockdown = readFileSync(hardOffPath, "utf8");
if (!/ALEXIS_LIVE_EXECUTION_HARD_OFF\s*=\s*true\s+as\s+const/.test(lockdown)) {
  fail("ALEXIS_LIVE_EXECUTION_HARD_OFF must remain true as const");
}
ok("ALEXIS_LIVE_EXECUTION_HARD_OFF=true");

if (portable) {
  ok(`portable mode (CI/Vercel) cwd=${root}`);
  const ghRepo = String(process.env.GITHUB_REPOSITORY || "").trim();
  if (ghRepo && ghRepo !== "SyNexusPro/SyNexus") {
    fail(`GITHUB_REPOSITORY must be SyNexusPro/SyNexus (got ${ghRepo})`);
  }
  const remote = git("git remote get-url origin");
  if (remote) {
    const remoteOk = CANONICAL_REMOTE_NEEDLES.some((needle) => remote.includes(needle));
    if (!remoteOk) fail(`origin must be SyNexusPro/SyNexus (got ${remote})`);
    ok(`origin ${remote}`);
  } else if (ghRepo === "SyNexusPro/SyNexus") {
    ok(`GitHub Actions repo ${ghRepo}`);
  } else {
    ok("git origin unavailable in builder — hard-off + forbidden-path checks only");
  }
  process.exit(0);
}

const canonical = (() => {
  try {
    return realpathSync(CANONICAL_ROOT);
  } catch {
    return CANONICAL_ROOT;
  }
})();

if (root !== canonical) {
  fail(`cwd must be ${CANONICAL_ROOT} (got ${root})`);
}

const toplevel = git("git rev-parse --show-toplevel");
if (!toplevel) fail("not inside a git repository");
let topReal = toplevel;
try {
  topReal = realpathSync(toplevel);
} catch {
  /* keep */
}
if (topReal !== canonical) {
  fail(`git toplevel must be ${CANONICAL_ROOT} (got ${topReal})`);
}

const remote = git("git remote get-url origin");
if (!remote) fail("origin remote is missing");
const remoteOk = CANONICAL_REMOTE_NEEDLES.some((needle) => remote.includes(needle));
if (!remoteOk) {
  fail(`origin must be SyNexusPro/SyNexus (got ${remote})`);
}

const fetch = git("git config --get remote.origin.fetch");
if (fetch && fetch !== "+refs/heads/*:refs/remotes/origin/*") {
  fail(`remote.origin.fetch must be +refs/heads/*:refs/remotes/origin/* (got ${fetch || "(empty)"})`);
}

const worktrees = git("git worktree list --porcelain");
const worktreePaths = worktrees
  .split("\n")
  .filter((line) => line.startsWith("worktree "))
  .map((line) => line.slice("worktree ".length).trim());
if (worktreePaths.length > 1) {
  fail(
    `expected exactly one git worktree (canonical). Found ${worktreePaths.length}: ${worktreePaths.join(", ")}`,
  );
}
if (worktreePaths.length === 1) {
  let wt = worktreePaths[0];
  try {
    wt = realpathSync(wt);
  } catch {
    /* keep */
  }
  if (wt !== canonical) {
    fail(`sole worktree must be canonical (got ${wt})`);
  }
}

ok(`canonical workspace ${root}`);
ok(`origin ${remote}`);
process.exit(0);
