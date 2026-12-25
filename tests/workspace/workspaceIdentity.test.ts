import assert from "node:assert/strict";
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { describe, it } from "node:test";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const repoRoot = resolve(new URL("../..", import.meta.url).pathname);

function runIdentity(env: NodeJS.ProcessEnv) {
  return execFileSync("node", ["scripts/verify-workspace-identity.mjs"], {
    cwd: repoRoot,
    encoding: "utf8",
    env,
  });
}

describe("sole authorized SyNexus workspace identity", () => {
  it("ships the always-on canonical workspace rule with enforcement language", () => {
    const rule = read(".cursor/rules/canonical-workspace.mdc");
    assert.match(rule, /alwaysApply:\s*true/);
    assert.match(rule, /\/Users\/chrisdebates\/SyNexus/);
    assert.match(rule, /SyNexusPro\/SyNexus/);
    assert.match(rule, /verify-workspace-identity/);
    assert.match(rule, /Best-of-N|best-of-n|worktree/i);
  });

  it("ships AGENTS.md pointing at the sole workspace and identity gate", () => {
    const agents = read("AGENTS.md");
    assert.match(agents, /\/Users\/chrisdebates\/SyNexus/);
    assert.match(agents, /verify-workspace-identity/);
    assert.match(agents, /ALEXIS_LIVE_EXECUTION_HARD_OFF/);
    assert.match(agents, /do not.*Best-of-N|Best-of-N/i);
    assert.match(agents, /portable/i);
  });

  it("ships the verify-workspace-identity script and npm gate", () => {
    assert.equal(existsSync(new URL("../../scripts/verify-workspace-identity.mjs", import.meta.url)), true);
    const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
    assert.match(String(pkg.scripts?.["verify:workspace"] || ""), /verify-workspace-identity/);
    assert.match(String(pkg.scripts?.["preflight:workspace"] || ""), /verify:workspace/);
    const script = read("scripts/verify-workspace-identity.mjs");
    assert.match(script, /looksLikeRemoteBuilderPath|\/home\/runner\/work\//);
    assert.match(script, /GITHUB_ACTIONS|VERCEL/);
  });

  it("passes the ambient identity gate for this environment (local strict or CI/Vercel portable)", () => {
    // Do not override CI/GITHUB_ACTIONS/VERCEL — ambient detection must work on runners.
    const out = runIdentity({ ...process.env });
    assert.match(out, /ALEXIS_LIVE_EXECUTION_HARD_OFF=true/);
    const onRemote =
      process.env.CI === "true" ||
      process.env.GITHUB_ACTIONS === "true" ||
      process.env.VERCEL === "1" ||
      process.env.VERCEL === "true" ||
      Boolean(process.env.VERCEL_ENV) ||
      repoRoot.includes("/home/runner/work/");
    if (onRemote) {
      assert.match(out, /OK: portable mode/);
      assert.doesNotMatch(out, /FAIL: cwd must be/);
    } else {
      assert.match(out, /OK: canonical workspace|OK: portable mode/);
    }
  });

  it("keeps portable mode available for CI/Vercel without requiring the local absolute path", () => {
    const out = runIdentity({
      ...process.env,
      SYNEXUS_WORKSPACE_IDENTITY: "portable",
      CI: "true",
      GITHUB_ACTIONS: "true",
      GITHUB_REPOSITORY: "SyNexusPro/SyNexus",
      VERCEL: "",
      VERCEL_ENV: "",
    });
    assert.match(out, /OK: portable mode/);
    assert.match(out, /ALEXIS_LIVE_EXECUTION_HARD_OFF=true/);
    assert.doesNotMatch(out, /FAIL: cwd must be/);
  });

  it("keeps strict absolute-path enforcement for the owner Mac only", () => {
    let canonical = "/Users/chrisdebates/SyNexus";
    try {
      canonical = realpathSync(canonical);
    } catch {
      /* missing on CI runners — expected */
    }
    let root = repoRoot;
    try {
      root = realpathSync(repoRoot);
    } catch {
      /* keep */
    }

    if (root === canonical) {
      const out = runIdentity({
        ...process.env,
        SYNEXUS_WORKSPACE_IDENTITY: "strict",
        CI: "",
        GITHUB_ACTIONS: "",
        VERCEL: "",
        VERCEL_ENV: "",
      });
      assert.match(out, /OK: canonical workspace/);
      assert.match(out, /ALEXIS_LIVE_EXECUTION_HARD_OFF=true/);
      return;
    }

    // On GitHub Actions / Vercel checkouts, forcing "strict" must still stay portable
    // (never demand the Mac path) while preserving hard-off + repo identity checks.
    const out = runIdentity({
      ...process.env,
      SYNEXUS_WORKSPACE_IDENTITY: "strict",
      CI: "true",
      GITHUB_ACTIONS: "true",
      GITHUB_REPOSITORY: "SyNexusPro/SyNexus",
    });
    assert.match(out, /OK: portable mode|OK: ALEXIS_LIVE_EXECUTION_HARD_OFF/);
    assert.doesNotMatch(out, /FAIL: cwd must be \/Users\/chrisdebates\/SyNexus/);
  });

  it("keeps project hooks that block extra worktrees and Best-of-N runners", () => {
    const hooks = read(".cursor/hooks.json");
    assert.match(hooks, /sessionStart/);
    assert.match(hooks, /beforeShellExecution/);
    assert.match(hooks, /subagentStart/);
    assert.match(hooks, /verify-workspace-identity|workspace-identity/);
    assert.equal(existsSync(new URL("../../.cursor/hooks/workspace-identity.sh", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../.cursor/hooks/deny-isolated-runners.sh", import.meta.url)), true);
  });
});
