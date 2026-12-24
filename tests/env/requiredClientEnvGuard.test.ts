import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("required client environment configuration", () => {
  it("documents VITE_WALLETCONNECT_PROJECT_ID in .env.example without a secret value", () => {
    const exampleUrl = new URL("../../.env.example", import.meta.url);
    assert.equal(existsSync(exampleUrl), true, ".env.example must stay in the repo");
    const example = readFileSync(exampleUrl, "utf8");
    assert.match(example, /^VITE_WALLETCONNECT_PROJECT_ID=/m);
    const line = example.split(/\r?\n/).find((row) => row.startsWith("VITE_WALLETCONNECT_PROJECT_ID=")) ?? "";
    const value = line.slice("VITE_WALLETCONNECT_PROJECT_ID=".length).trim();
    assert.equal(value.length === 0 || value === "your_walletconnect_project_id", true, "example must not embed the live project ID");
  });

  it("keeps WalletConnect and Reown hosts in production CSP", () => {
    const vercel = read("vercel.json");
    const headers = read("lib/server/httpSecurityHeaders.ts");
    for (const src of [vercel, headers]) {
      assert.match(src, /https:\/\/\*\.walletconnect\.com/);
      assert.match(src, /https:\/\/\*\.walletconnect\.org/);
      assert.match(src, /https:\/\/verify\.walletconnect\.com/);
      assert.match(src, /https:\/\/\*\.reown\.com/);
    }
  });
});
