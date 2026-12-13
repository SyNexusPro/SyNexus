#!/usr/bin/env node
/**
 * Forward-only release checks. Does not deploy.
 */
import { execSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

function fail(message) {
  console.error(message);
  process.exit(1);
}

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const version = String(pkg.version || "0");
const parts = version.split(".").map((part) => Number(part) || 0);
if (parts[0] < 1 || (parts[0] === 1 && (parts[1] ?? 0) < 5)) {
  fail(`Package version ${version} is older than the verified minimum 1.5.`);
}

const android = readFileSync("android/app/build.gradle", "utf8");
const versionCode = Number(android.match(/versionCode\s+(\d+)/)?.[1] || 0);
if (versionCode < 7) fail(`Android versionCode ${versionCode} is older than the verified minimum 7.`);

if (existsSync("hera-android/app/build.gradle")) {
  const hera = readFileSync("hera-android/app/build.gradle", "utf8");
  const heraCode = Number(hera.match(/versionCode\s+(\d+)/)?.[1] || 0);
  if (heraCode < 17) fail(`Hera companion versionCode ${heraCode} is older than the verified minimum 17.`);
  const main = readFileSync("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java", "utf8");
  if (/127\.0\.0\.1:5173|localhost:5173/.test(main)) {
    fail("Hera companion MainActivity must not load localhost Vite.");
  }
  if (!/HERA_API_ORIGIN\s*=\s*"https:\/\/www\.synexus\.pro"/.test(main)) {
    fail("Hera companion MainActivity must target the live SyNexus API origin.");
  }
  if (!/appassets\.androidplatform\.net/.test(main) && !/assets\/www\/hera\.html/.test(main)) {
    fail("Hera companion MainActivity must load the bundled companion shell.");
  }
  if (!existsSync("hera-android/app/src/main/java/com/titanai/hera/OwnerVault.java")) {
    fail("Hera companion OwnerVault is required for persistent owner-device auth.");
  }
  if (!existsSync("hera-android/app/src/main/java/com/titanai/hera/CloudAuth.java")) {
    fail("Hera companion CloudAuth is required for silent live-backend authentication.");
  }
  if (!existsSync("hera-android/app/src/main/java/com/titanai/hera/UpdateChecker.java")) {
    fail("Hera companion UpdateChecker is required for wireless APK updates.");
  }
  if (!/hera-authing/.test(main) || !/saveOwnerCredentials/.test(main)) {
    fail("Hera companion must hide God-mode login after bind and capture owner credentials.");
  }
}

for (const file of [
  "src/hera-companion/companion.css",
  "src/hera-companion/main.tsx",
  "public/hera/hera-face.jpg",
  ".cursor/rules/forward-only-development.mdc",
  "docs/FORWARD_ONLY_DEVELOPMENT.md",
]) {
  if (!existsSync(file)) fail(`Required preserved file is missing: ${file}`);
}

const live = readFileSync("lib/server/alexis/liveLockdown.ts", "utf8");
if (!/ALEXIS_LIVE_EXECUTION_HARD_OFF\s*=\s*true/.test(live)) {
  fail("Live execution hard-off is not set.");
}

const baselineRefs = [
  "refs/tags/SYNEXUS-LOCKED-BASELINE-V1",
  "SYNEXUS-LOCKED-BASELINE-V1",
  "baseline/synexus-verified-20261211",
];
const hasBaseline = baselineRefs.some((ref) => {
  try {
    execSync(`git rev-parse --verify ${ref}`, { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
});
if (!hasBaseline) {
  fail(
    "Locked baseline ref missing. Expected SYNEXUS-LOCKED-BASELINE-V1 (or historical baseline/synexus-verified-20261211).",
  );
}

console.log("Forward-only gate passed.");
