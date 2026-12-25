import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("SYNEXUS-LOCKED-BASELINE-V1 permanent protections", () => {
  it("ships the always-on locked baseline Cursor rule", () => {
    const rule = read(".cursor/rules/synexus-locked-baseline-v1.mdc");
    assert.match(rule, /alwaysApply:\s*true/);
    assert.match(rule, /SYNEXUS-LOCKED-BASELINE-V1/);
    assert.match(rule, /baseline\/SYNEXUS-LOCKED-V1/);
    assert.match(rule, /Marin/);
    assert.match(rule, /force-push/i);
  });

  it("points forward-only development at the locked baseline", () => {
    const forward = read(".cursor/rules/forward-only-development.mdc");
    assert.match(forward, /SYNEXUS-LOCKED-BASELINE-V1/);
    assert.match(forward, /baseline\/SYNEXUS-LOCKED-V1/);
  });

  it("keeps Hera companion restore guards present", () => {
    assert.equal(existsSync(new URL("../../tests/hera-voice/companionRestoreGuards.test.ts", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../scripts/verify-hera-companion-protected.mjs", import.meta.url)), true);
  });

  it("pins the canonical local workspace and full-branch git fetch", () => {
    const rule = read(".cursor/rules/canonical-workspace.mdc");
    assert.match(rule, /alwaysApply:\s*true/);
    assert.match(rule, /\/Users\/chrisdebates\/SyNexus/);
    assert.match(rule, /origin\/main/);
    assert.match(rule, /\+refs\/heads\/\*:refs\/remotes\/origin\/\*/);
    assert.match(rule, /verify-workspace-identity/);
  });
});
