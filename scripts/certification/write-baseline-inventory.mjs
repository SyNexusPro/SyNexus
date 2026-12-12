#!/usr/bin/env node
/**
 * Records versions, dependency versions, and configuration names.
 * Never writes secret values.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";

const pkg = JSON.parse(readFileSync("package.json", "utf8"));
const hash = (file) => existsSync(file) ? createHash("sha256").update(readFileSync(file)).digest("hex") : null;
const android = readFileSync("android/app/build.gradle", "utf8");
const hera = existsSync("hera-android/app/build.gradle") ? readFileSync("hera-android/app/build.gradle", "utf8") : "";
const names = existsSync(".env.local")
  ? readFileSync(".env.local", "utf8").split("\n").map((line) => line.split("=")[0]?.trim()).filter((name) => name && !name.startsWith("#"))
  : [];

const inventory = {
  recordedAt: new Date().toISOString(),
  package: { name: pkg.name, version: pkg.version },
  dependencies: pkg.dependencies ?? {},
  devDependencies: pkg.devDependencies ?? {},
  git: {
    head: execSync("git rev-parse HEAD", { encoding: "utf8" }).trim(),
    branch: execSync("git rev-parse --abbrev-ref HEAD", { encoding: "utf8" }).trim(),
    baselineTag: "baseline/synexus-verified-20261211",
  },
  android: {
    applicationId: android.match(/applicationId\s+"([^"]+)"/)?.[1] ?? null,
    versionCode: Number(android.match(/versionCode\s+(\d+)/)?.[1] || 0),
    versionName: android.match(/versionName\s+"([^"]+)"/)?.[1] ?? null,
  },
  heraAndroid: {
    applicationId: hera.match(/applicationId\s+"([^"]+)"/)?.[1] ?? null,
    versionCode: Number(hera.match(/versionCode\s+(\d+)/)?.[1] || 0),
    versionName: hera.match(/versionName\s+"([^"]+)"/)?.[1] ?? null,
  },
  lockedHashes: {
    companionCss: hash("src/hera-companion/companion.css"),
    companionMain: hash("src/hera-companion/main.tsx"),
    face: hash("public/hera/hera-face.jpg"),
  },
  configurationNames: names,
  features: [
    "Hera executive intelligence",
    "Hera standalone companion",
    "Alexis paper trading",
    "Myrmidon specialist legion",
    "Security veto",
    "Risk engine with 50% hard capital ceiling",
    "Copy-trading controls",
    "SyNScan",
    "GoPlus authenticated security",
    "Owner dashboard",
    "Live execution hard-off",
  ],
};

mkdirSync("docs/testing-reports/titan-alexis-five-agent-20261211", { recursive: true });
writeFileSync(
  "docs/testing-reports/titan-alexis-five-agent-20261211/BASELINE_INVENTORY.json",
  `${JSON.stringify(inventory, null, 2)}\n`,
);
console.log("Baseline inventory written without secret values.");
