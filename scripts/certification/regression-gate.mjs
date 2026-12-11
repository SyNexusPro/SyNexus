#!/usr/bin/env node
/**
 * Required regression gate for the certified SyNexus tree.
 * Exits non-zero when unit tests fail. Does not deploy.
 */
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

function collect(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) collect(path, out);
    else if (name.endsWith(".test.ts")) out.push(path);
  }
  return out;
}

const files = ["lib", "src", "tests"].flatMap((dir) => collect(dir)).sort();
const result = spawnSync("npx", ["tsx", "--test", "--test-concurrency=1", ...files], {
  stdio: "inherit",
});
if (result.status !== 0) {
  console.error("Regression gate failed. Production replacement is blocked until the required tests pass.");
  process.exit(result.status || 1);
}
console.log("Regression gate passed.");
