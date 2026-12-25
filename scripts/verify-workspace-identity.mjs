#!/usr/bin/env node
/**
 * Fail closed unless this process is running inside the sole authorized
 * SyNexus development workspace. Used before coding, commit, build, and deploy.
 *
 * Does not print or require secrets. Does not mutate git state.
 */
import { execSync } from "node:child_process";
import { existsSync, realpathSync } from "node:fs";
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

const root = resolveRoot();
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

for (const fragment of FORBIDDEN_PATH_FRAGMENTS) {
  if (root.includes(fragment)) {
    fail(`path looks like a recovery/checkpoint/worktree clone (${fragment})`);
  }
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

const hardOffPath = resolve(root, "lib/server/alexis/liveLockdown.ts");
if (!existsSync(hardOffPath)) fail("liveLockdown.ts missing");
const lockdown = (await import("node:fs")).readFileSync(hardOffPath, "utf8");
if (!/ALEXIS_LIVE_EXECUTION_HARD_OFF\s*=\s*true\s+as\s+const/.test(lockdown)) {
  fail("ALEXIS_LIVE_EXECUTION_HARD_OFF must remain true as const");
}

ok(`canonical workspace ${root}`);
ok(`origin ${remote}`);
ok("ALEXIS_LIVE_EXECUTION_HARD_OFF=true");
process.exit(0);
