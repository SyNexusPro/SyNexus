#!/usr/bin/env node
/**
 * Fail if approved Hera companion restore components drift without an
 * intentional checkpoint update. Prevents silent voice/wake/art regressions.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = resolve(process.cwd());
const checkpoint = resolve(root, "checkpoint/hera-android-restore-1.14-20261211/PROTECTED.json");
if (!existsSync(checkpoint)) {
  console.error("Missing protected checkpoint:", checkpoint);
  process.exit(1);
}

const locked = JSON.parse(readFileSync(checkpoint, "utf8"));
const failures = [];

function hashFile(abs) {
  return createHash("sha256").update(readFileSync(abs)).digest("hex");
}

for (const [rel, expected] of Object.entries(locked.files || {})) {
  const abs = resolve(root, rel);
  if (!existsSync(abs)) {
    failures.push(`missing: ${rel}`);
    continue;
  }
  const actual = hashFile(abs);
  if (actual !== expected) {
    failures.push(`changed: ${rel}\n  expected ${expected}\n  actual   ${actual}`);
  }
}

// Hard pins independent of hash file so voice/wake cannot be swapped quietly.
const main = readFileSync(resolve(root, "hera-android/app/src/main/java/com/titanai/hera/MainActivity.java"), "utf8");
const preference = readFileSync(resolve(root, "src/lib/hera/heraVoicePreference.ts"), "utf8");
const gradle = readFileSync(resolve(root, "hera-android/app/build.gradle"), "utf8");
const manifest = readFileSync(resolve(root, "hera-android/app/src/main/AndroidManifest.xml"), "utf8");

if (!main.includes("__HERA_APPROVED_VOICE__='marin'")) failures.push("MainActivity lost Marin voice pin");
if (!main.includes("refusing browser TTS fallback")) failures.push("MainActivity lost TTS fallback block");
if (!main.includes("startWakeWord")) failures.push("MainActivity lost wake bridge");
if (!preference.includes("__HERA_APPROVED_VOICE__")) failures.push("heraVoicePreference lost approved voice pin");
if (!manifest.includes("HeraWakeService")) failures.push("manifest lost HeraWakeService");
if (!/versionName "1\.14-hera"/.test(gradle) && !/versionName "1\.\d+-hera"/.test(gradle)) {
  failures.push("companion versionName must remain *-hera");
}

if (failures.length) {
  console.error("Hera companion protected-component verification FAILED:");
  for (const f of failures) console.error("-", f);
  console.error("\nIf this change is intentional, refresh checkpoint/hera-android-restore-1.14-20261211/PROTECTED.json");
  process.exit(1);
}

console.log("Hera companion protected components OK (", Object.keys(locked.files).length, "hashes )");
