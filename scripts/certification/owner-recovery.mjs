#!/usr/bin/env node
/**
 * Owner-authorized recovery helper.
 * Does not run unless OWNER_RECOVERY_AUTHORIZED=yes.
 * Copies newer local user data aside before restoring baseline files.
 * Does not delete backups. Does not restore secrets into Git.
 */
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

if (process.env.OWNER_RECOVERY_AUTHORIZED !== "yes") {
  console.error("Recovery requires OWNER_RECOVERY_AUTHORIZED=yes.");
  process.exit(1);
}

const backup = "/Users/chrisdebates/Documents/SyNexus-Baseline-20261211/working-tree";
if (!existsSync(backup)) {
  console.error("Verified baseline backup is missing. Recovery stopped.");
  process.exit(1);
}

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const preserve = join("/Users/chrisdebates/Documents/SyNexus-Baseline-20261211", `newer-user-data-${stamp}`);
mkdirSync(preserve, { recursive: true, mode: 0o700 });
for (const name of [".alexis-intelligence", ".hera-owner-jobs", ".env.local"]) {
  if (existsSync(name)) cpSync(name, join(preserve, name), { recursive: true });
}
console.log(`Newer user data preserved at ${preserve}. Baseline files were not overwritten automatically.`);
console.log("An owner must review the preserved data before any restore. Functionality is not downgraded by this step.");
