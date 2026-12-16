#!/usr/bin/env node
/**
 * SynScan naming regression guard.
 * Official product name: SynScan (S-Y-N-S-C-A-N). Reject SyncScan / CynScan as branding.
 * Allows intentional negation / rejected-alias lists / typo routers / historical exam "not SyncScan" text.
 */
import { readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.cwd();
const outDir = join(root, "docs/testing-reports/synscan-naming-guard");

const SKIP_DIR = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "coverage",
  ".vercel",
  "docs/testing-reports",
  "checkpoint",
  "android/app/build",
  "hera-android/app/build",
  "ios/App/App/public",
]);

const SKIP_FILE = new Set([
  "scripts/certification/synscan-naming-guard.mjs",
  ".cursor/rules/synscan-naming.mdc",
]);

const EXT = new Set([".ts", ".tsx", ".js", ".mjs", ".cjs", ".md", ".mdc", ".css", ".json", ".yml", ".yaml", ".txt"]);

/** Forbidden as positive branding (case-sensitive product tokens). */
const FORBIDDEN = [
  /\bSyncScan\b/g,
  /\bCynScan\b/g,
  /\bCynSyncScan\b/g,
  /\bSYNCSCAN\b/g,
  /\bCYNSCAN\b/g,
  /\bSyNScan\b/g,
];

/** Lines that may mention forbidden tokens intentionally. */
function allowedContext(line, nearby = "") {
  const l = `${line}\n${nearby}`.toLowerCase();
  // Negation / contrast / exam stems that teach the wrong name is wrong.
  if (
    /never\s+(syncscan|cynscan|synscan)|never\s+syncscan\s*\/\s*cynscan|not\s+[“"']?(syncscan|cynscan)|vs\s+(syncscan|cynscan)|(syncscan|cynscan)\s+(or|vs)\s+synscan|synscan\s+(or|vs)\s+(syncscan|cynscan)|(syncscan|cynscan)\s+is\s+not|aliasesrejected|mustnotinclude|misspell|reject(ed)?|legacy|typo|incorrect|forbidden|naming correction/.test(
      l,
    )
  ) {
    return true;
  }
  if (/securityscreenaliasesrejected|sync\s*\?\s*scan|cyn\s*\?\s*scan|\(sync\|cyn\|syn\)/.test(l)) return true;
  if (/syncscan is the official|syncscan is official/.test(l)) return true; // exam negative keys
  return false;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const abs = join(dir, name);
    const rel = relative(root, abs).replace(/\\/g, "/");
    if ([...SKIP_DIR].some((s) => rel === s || rel.startsWith(`${s}/`))) continue;
    let st;
    try {
      st = statSync(abs);
    } catch {
      continue;
    }
    if (st.isDirectory()) walk(abs, out);
    else {
      const i = name.lastIndexOf(".");
      const ext = i >= 0 ? name.slice(i) : "";
      if (EXT.has(ext) || name.endsWith(".mdc")) out.push(abs);
    }
  }
  return out;
}

const hits = [];
for (const abs of walk(root)) {
  const rel = relative(root, abs).replace(/\\/g, "/");
  if (SKIP_FILE.has(rel)) continue;
  const text = readFileSync(abs, "utf8");
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nearby = lines.slice(Math.max(0, i - 24), Math.min(lines.length, i + 2)).join("\n");
    for (const re of FORBIDDEN) {
      re.lastIndex = 0;
      if (!re.test(line)) continue;
      if (allowedContext(line, nearby)) continue;
      hits.push({ file: rel, line: i + 1, text: line.trim().slice(0, 160) });
    }
  }
}

mkdirSync(outDir, { recursive: true });
const report = {
  generatedAt: new Date().toISOString(),
  official: "SynScan",
  forbiddenAsBranding: ["SyncScan", "CynScan", "CynSyncScan", "SYNCSCAN", "CYNSCAN", "SyNScan"],
  hitCount: hits.length,
  hits,
  legacyNote:
    "Historical docs/testing-reports exam RAW_RESULTS retain SyncScan in quiz stems (intentionally excluded). Router still accepts SyncScan/CynScan typos.",
};
writeFileSync(join(outDir, "REPORT.json"), JSON.stringify(report, null, 2));

if (hits.length) {
  console.error(`SynScan naming guard FAILED: ${hits.length} unintended hit(s)`);
  for (const h of hits.slice(0, 40)) console.error(`  ${h.file}:${h.line}: ${h.text}`);
  if (hits.length > 40) console.error(`  … +${hits.length - 40} more`);
  process.exit(1);
}

console.log("SynScan naming guard passed (0 unintended SyncScan/CynScan/SyNScan branding hits).");
