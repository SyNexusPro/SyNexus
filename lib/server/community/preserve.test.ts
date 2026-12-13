/**
 * Phase 0 preserve locks for The Wire / SyNexus Community.
 * These assert product invariants that later phases must not regress.
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import {
  pickMembershipTier,
  socialNetworkAllowed,
} from "../membership/policy.js";
import { WIRE_BOTS } from "../wire/bots.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

test("Pantheon and owner open social; Next Level and trial do not", () => {
  assert.equal(socialNetworkAllowed("pantheon", false), true);
  assert.equal(socialNetworkAllowed("free", true), true);
  assert.equal(socialNetworkAllowed("next_level", false), false);
  const trial = pickMembershipTier({
    owner: false,
    pantheon: false,
    nextLevel: false,
    trial: true,
  });
  assert.equal(trial, "next_level");
  assert.equal(socialNetworkAllowed(trial, false), false);
});

test("community config keeps The Wire name and /community path", () => {
  const src = readFileSync(join(root, "src/config/community.ts"), "utf8");
  assert.match(src, /THE_WIRE_NAME\s*=\s*"The Wire"/);
  assert.match(src, /COMMUNITY_PATH\s*=\s*"\/community"/);
});

test("production Vercel project is synexus, not HiveMind", () => {
  // `.vercel/project.json` is local-link only (gitignored). CI asserts the
  // committed production-protection manifest; local runs still verify the link.
  const protection = readFileSync(
    join(root, "docs/baseline/PRODUCTION-PROTECTION.md"),
    "utf8",
  );
  assert.match(protection, /Vercel project:\s*`synexus`/);
  assert.match(protection, /prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4/);

  const localProjectPath = join(root, ".vercel/project.json");
  if (existsSync(localProjectPath)) {
    const project = JSON.parse(readFileSync(localProjectPath, "utf8")) as {
      projectName?: string;
    };
    assert.equal(project.projectName, "synexus");
  }

  const vercel = readFileSync(join(root, "vercel.json"), "utf8");
  assert.match(vercel, /\/api\/cron\/wire-desk/);
  assert.match(vercel, /\/api\/cron\/hera-accuracy/);
  assert.doesNotMatch(vercel, /hivemind/i);
  // Hobby-safe: no sub-daily cron expressions (blocks Git deployments on Hobby).
  assert.doesNotMatch(vercel, /\*\/\d+\s+\*/);
  assert.match(vercel, /\/api\/cron\/hera-jobs/);
  // Gateway must ship titan canon text with heraPrompt (Realtime voice).
  assert.match(vercel, /src\/lib\/titan\/\*\*/);
  // Companion OTA assets must not be swallowed by the SPA rewrite.
  assert.match(vercel, /hera-companion\/\.\*/);
});

test("legacy HiveMind localStorage keys still migrate into SyNexus keys", () => {
  const migrate = readFileSync(join(root, "src/lib/legacyStorageMigrate.ts"), "utf8");
  assert.match(migrate, /hivemind_paid_plan/);
  assert.match(migrate, /synexus_paid_plan/);
});

test("gateway still registers community access, shield, and wire-desk", () => {
  const gateway = readFileSync(join(root, "api/gateway.ts"), "utf8");
  assert.match(gateway, /\/api\/community\/access/);
  assert.match(gateway, /\/api\/community\/shield/);
  assert.match(gateway, /\/api\/cron\/wire-desk/);
  assert.match(gateway, /\/api\/cron\/hera-accuracy/);
});

test("Olympus Wire division bots remain five desk publishers", () => {
  assert.equal(WIRE_BOTS.length, 5);
});

test("Hera face assets are preserved for later Wire integration", () => {
  const portrait = readFileSync(
    join(root, "src/components/hera/HeraHologramPortrait.tsx"),
    "utf8",
  );
  assert.match(portrait, /HERA_FACE_SRC\s*=\s*"\/hera\/hera-face\.jpg(?:\?[^"]*)?"/);
});
