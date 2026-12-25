import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { execFileSync } from "node:child_process";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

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
  });

  it("ships the verify-workspace-identity script and npm gate", () => {
    assert.equal(existsSync(new URL("../../scripts/verify-workspace-identity.mjs", import.meta.url)), true);
    const pkg = JSON.parse(read("package.json")) as { scripts?: Record<string, string> };
    assert.match(String(pkg.scripts?.["verify:workspace"] || ""), /verify-workspace-identity/);
    assert.match(String(pkg.scripts?.["preflight:workspace"] || ""), /verify:workspace/);
  });

  it("passes the identity gate in this checkout", () => {
    const out = execFileSync("node", ["scripts/verify-workspace-identity.mjs"], {
      cwd: new URL("../..", import.meta.url).pathname,
      encoding: "utf8",
      env: { ...process.env, SYNEXUS_WORKSPACE_IDENTITY: "strict", CI: "", GITHUB_ACTIONS: "", VERCEL: "" },
    });
    assert.match(out, /OK: canonical workspace/);
    assert.match(out, /ALEXIS_LIVE_EXECUTION_HARD_OFF=true/);
  });

  it("stays portable on CI/Vercel without requiring the local absolute path", () => {
    const script = read("scripts/verify-workspace-identity.mjs");
    assert.match(script, /portable mode|detectPortableMode|GITHUB_ACTIONS|VERCEL/);
    const out = execFileSync("node", ["scripts/verify-workspace-identity.mjs"], {
      cwd: new URL("../..", import.meta.url).pathname,
      encoding: "utf8",
      env: {
        ...process.env,
        SYNEXUS_WORKSPACE_IDENTITY: "portable",
        CI: "true",
        GITHUB_ACTIONS: "true",
        GITHUB_REPOSITORY: "SyNexusPro/SyNexus",
        VERCEL: "",
      },
    });
    assert.match(out, /OK: portable mode/);
    assert.match(out, /ALEXIS_LIVE_EXECUTION_HARD_OFF=true/);
    assert.doesNotMatch(out, /FAIL: cwd must be/);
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
