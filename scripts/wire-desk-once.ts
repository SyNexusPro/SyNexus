/**
 * Run The Wire desk once locally:
 *   npm run wire:desk
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";
import { runWireDesk } from "../lib/server/wire/runDesk.ts";

function loadEnvFile(path: string) {
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile(resolve(process.cwd(), ".env.local"));
loadEnvFile(resolve(process.cwd(), ".env"));

const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const key = [process.env.SUPABASE_SECRET_KEY, process.env.SUPABASE_SERVICE_ROLE_KEY]
  .map((value) => String(value || "").trim())
  .find((value) => value.startsWith("sb_secret_") || value.startsWith("eyJ"));
if (!url || !key) {
  console.error("Missing SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  process.exit(1);
}

const admin = createClient(url.trim(), key.trim(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const result = await runWireDesk(admin);
console.log(
  JSON.stringify(
    {
      ok: result.ok,
      candidates: result.candidates,
      posted: result.publish.posted,
      skipped: result.publish.skipped,
      errors: result.publish.errors,
      bots: result.bots.map((b) => b.slug),
    },
    null,
    2,
  ),
);
process.exit(result.publish.errors.length ? 1 : 0);
