/**
 * Authorized read-only view of the running SyNexus system for Hera.
 * Secret values are never included. Nothing here deploys, deletes, or trades.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { integrationPresence } from "../owner/integrationStatus.js";
import { HELIUS_DISABLED } from "../helius/client.js";
import { NANSEN_DISABLED } from "../market/nansen.js";
import { existingAgents, workforceRoster } from "./olympus.js";
import { listOwnerJobs, listOwnerJobsSynced } from "../heraDeveloper/ownerJobs.js";
import { liveTradingMustStayDisabled } from "../heraDeveloper/ownerCommand.js";
import { liveLockdownSnapshot } from "../alexis/liveLockdown.js";
import { listDeveloperProposals } from "../heraDeveloper/store.js";
import { readOwnerInstructions, saveOwnerInstruction } from "../owner/heraDirect.js";
import { collectOwnerBrief } from "../owner/briefCollect.js";

const execFileAsync = promisify(execFile);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const DECISION_PATH = join(ROOT, ".hera-owner-jobs", "decisions.json");

type Env = Record<string, string | undefined>;

function git(args: string[]): Promise<string> {
  return execFileAsync("git", args, { cwd: ROOT, timeout: 12_000 })
    .then((result) => result.stdout.trim())
    .catch(() => "");
}

function flagState(env: Env, name: string): string {
  const value = (env[name] ?? "").trim().toLowerCase();
  if (!value) return "unset";
  return value === "true" ? "true" : "false";
}

export function decisionFromUtterance(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").trim();
  if (cleaned.length < 12 || cleaned.length > 280) return null;
  if (/\b(?:sk-|password|private key|seed phrase|api key)\b/i.test(cleaned)) return null;
  if (!/\b(?:we decided|remember that|the plan is|keep|do not|don't|from now on|i want you to)\b/i.test(cleaned)) return null;
  return cleaned;
}

export function saveOwnerDecision(text: string, env?: Env, ownerUserId?: string): boolean {
  const note = decisionFromUtterance(text);
  if (!note) return false;
  try {
    mkdirSync(dirname(DECISION_PATH), { recursive: true });
    let notes: string[] = [];
    try {
      const parsed = JSON.parse(readFileSync(DECISION_PATH, "utf8")) as { notes?: string[] };
      notes = Array.isArray(parsed.notes) ? parsed.notes : [];
    } catch {
      notes = [];
    }
    if (!notes.includes(note)) notes.unshift(note);
    writeFileSync(DECISION_PATH, JSON.stringify({ notes: notes.slice(0, 40) }, null, 2));
  } catch {
    /* serverless read-only filesystem: Postgres store handles persistence */
  }
  if (env && ownerUserId) {
    void saveOwnerInstruction(env, ownerUserId, note, "utterance").catch(() => undefined);
  }
  return true;
}

export function readOwnerDecisions(): string[] {
  try {
    if (!existsSync(DECISION_PATH)) return [];
    const parsed = JSON.parse(readFileSync(DECISION_PATH, "utf8")) as { notes?: string[] };
    return Array.isArray(parsed.notes) ? parsed.notes.slice(0, 8) : [];
  } catch {
    return [];
  }
}

async function searchCode(query: string): Promise<string> {
  const words = query.match(/\b[A-Za-z][A-Za-z0-9_]{3,40}\b/g) ?? [];
  const term = words.find((word) => /[a-z][A-Z]/.test(word)) ?? words.find((word) => /^(hera|alexis|synexus|titan)/i.test(word) && word.length > 6);
  if (!term) return "";
  try {
    const result = await execFileAsync("git", ["grep", "-l", "-I", term, "--", "src", "lib", "api"], {
      cwd: ROOT,
      timeout: 12_000,
      maxBuffer: 200_000,
    });
    const files = result.stdout
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line && !line.includes(".env"))
      .sort((a, b) => Number(b.includes(term)) - Number(a.includes(term)))
      .slice(0, 8);
    return files.length ? `Code references for ${term}: ${files.join(", ")}.` : `No source file matched ${term}.`;
  } catch {
    return `Source search for ${term} returned no readable match.`;
  }
}

/** Compact read-only map of SyNexus product surfaces for owner Hera. No secrets. */
export function synexusInteriorMap(): string {
  return [
    "SyNexus interior map (read-only):",
    "Home + #synscan SynScan; /markets; /news The Wire; /watchlist; /token/:id; /trade; /wallet;",
    "/pricing membership (Next Level $10/mo, Pantheon $20/mo, Stripe on web, Apple IAP on iOS);",
    "/academy; /alexis + /alexis/setup; /trading-gateway; /pulse; /security; /hub; /invite;",
    "Pantheon social when entitled; owner desks /owner/hera, /owner/olympus, /owner/integrations, /owner/intelligence, /hera-developer;",
    "Hera companion Android (Marin); Alexis paper pipeline Spotter→Researcher→Challenger→Risk→Operator;",
    "Myrmidon corps under Alexis; Aegis half-wallet hard max; live trading hard-off.",
  ].join(" ");
}

export async function investigateSyNexus(query: string, env: Env): Promise<string> {
  const [branch, sha, dirty] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"]),
    git(["rev-parse", "--short", "HEAD"]),
    git(["status", "--porcelain"]),
  ]);
  const changed = dirty ? dirty.split("\n").filter(Boolean).length : 0;
  const integrations = integrationPresence(env);
  const configured = integrations.filter((row) => row.configured).map((row) => row.service);
  const missing = integrations.filter((row) => !row.configured).map((row) => row.service);
  const jobs = listOwnerJobs();
  const open = jobs.jobs.filter((job) => !["completed", "cancelled", "failed"].includes(job.status));
  const agents = existingAgents().slice(0, 16);
  const decisions = readOwnerDecisions();
  const code = /\b(code|file|function|component|where|implement|bug|error)\b/i.test(query) ? await searchCode(query) : "";
  const version = existsSync(join(ROOT, "package.json"))
    ? (JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as { version?: string }).version || "unknown"
    : "unknown";
  const lockdown = liveLockdownSnapshot(env);

  return [
    `SyNexus investigation of the running system.`,
    synexusInteriorMap(),
    `Version ${version}. Branch ${branch || "unknown"} at ${sha || "unknown"}. Uncommitted paths: ${changed}.`,
    `Live trading flags: ALEXIS_LIVE_TRADING_ENABLED=${flagState(env, "ALEXIS_LIVE_TRADING_ENABLED")}, TITAN_GATEWAY_LIVE_ENABLED=${flagState(env, "TITAN_GATEWAY_LIVE_ENABLED")}, VITE_TRADING_ENABLED=${flagState(env, "VITE_TRADING_ENABLED")}. Live trading disabled: ${liveTradingMustStayDisabled(env) ? "yes" : "no"}. Alexis paper hard-off=${lockdown.hardOff}.`,
    `Configured integrations: ${configured.join(", ") || "none"}.`,
    missing.length ? `Integrations without a local value: ${missing.join(", ")}.` : "Every listed integration has a local value.",
    `Olympus agents: ${agents.join(", ") || "none listed"}. Workforce roles: ${workforceRoster().length}.`,
    open.length ? `Open assignments: ${open.map((job) => `${job.kind} ${job.status}`).join(", ")}.` : "No development assignments are open.",
    decisions.length ? `Remembered owner decisions: ${decisions.join(" | ")}` : "No owner decision has been stored yet.",
    "Improvements require owner approval via owner_dev_task / Hera Developer Approve-Reject. Nothing was changed by this read.",
    code,
    "Secret values were not read. Production was not changed.",
  ]
    .filter(Boolean)
    .join(" ");
}

export async function collectHeraFindings(env: Env): Promise<string> {
  const investigation = await investigateSyNexus("system health and missing integrations", env);
  const findings: string[] = [];
  if (NANSEN_DISABLED) findings.push("Nansen is disabled for now, so smart-money reads stay unavailable without inventing data.");
  else if (!env.NANSEN_API_KEY?.trim()) findings.push("Nansen has no local key, so wallet-intelligence reads from Nansen stay unavailable.");
  else findings.push("Nansen is keyed; if the plan is out of credits, smart-money reads stay RESTRICTED without inventing data.");
  if (HELIUS_DISABLED) findings.push("Helius is disabled for now. Solana reads use Shyft/Flux/Alchemy/public RPC fallbacks.");
  else if (!env.HELIUS_API_KEY?.trim()) findings.push("Helius has no local key.");
  else findings.push("Helius is configured. A quota failure still falls back to Flux/Alchemy/public Solana RPC.");
  if (!env.SHYFT_API_KEY?.trim() && !env.SHYFT_RPC_URL?.trim()) findings.push("Shyft has no local key, so the first Solana RPC fallback is unavailable.");
  else findings.push("Shyft is configured as the first Solana RPC fallback. Its key stays server-side.");
  if (!env.SANTIMENT_API_KEY?.trim()) findings.push("Santiment has no local key, so on-chain activity metrics stay unavailable.");
  if (!env.ARKHAM_API_KEY?.trim()) findings.push("Arkham has no local key, so entity labels stay unavailable until ARKHAM_API_KEY is set.");
  if (!env.COINGECKO_API_KEY?.trim()) findings.push("CoinGecko has no key and uses public access, which can rate-limit.");
  if (liveTradingMustStayDisabled(env)) findings.push("Live trading remains disabled.");
  return `Proactive findings, held until asked and never spoken over a conversation. ${findings.join(" ")} ${investigation}`;
}

export function needsSystemInvestigation(query: string): boolean {
  return /\b(synexus|titan|codebase|deployment|deployments|database|feature|agents?|error|errors|repository|branch|integration|integrations|system state|what(?:'s| is) broken|investigate|implemented|where is|interior|product map|app surface|see everything|inside (?:the )?(?:app|product|synexus)|overview of (?:the )?(?:app|product|system|synexus)|what(?:'s| is) in synexus|improve (?:the )?(?:app|product|synexus)|fix (?:the )?(?:app|product|synexus))\b/i.test(
    query,
  );
}

export function needsExternalResearch(query: string): boolean {
  return /\b(research|look up|who is|explain|history of|what is)\b/i.test(query) && !/\b(price|token|mint|liquidity)\b/i.test(query);
}

export async function researchExternalTopic(query: string): Promise<string> {
  const topic = query
    .replace(/^(please\s+)?(research|look up|explain|who is|what is|history of)\s+/i, "")
    .replace(/[?.!]+$/, "")
    .trim()
    .slice(0, 80);
  if (topic.length < 3) return "External research: no topic was clear enough to look up.";
  const headers = { accept: "application/json", "user-agent": "SyNexusHera/1.5 (owner research; read-only)" };
  const named = topic.match(/\b(Solana|Bitcoin|Ethereum|SyNexus)\b/i)?.[0];
  let title = named || topic;
  const summary = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
    signal: AbortSignal.timeout(8_000),
    headers,
  });
  if (!summary.ok) {
    const search = await fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&namespace=0&format=json&search=${encodeURIComponent(named || topic)}`,
      { signal: AbortSignal.timeout(8_000), headers },
    );
    if (!search.ok) return `External research: UNAVAILABLE (HTTP ${summary.status}). Do not invent the missing facts.`;
    const found = (await search.json()) as [string, string[]];
    title = found[1]?.[0] || "";
    if (!title) return "External research found no matching public page. Do not invent the missing facts.";
  }
  if (!summary.ok && named) title = named;
  const response = summary.ok
    ? summary
    : await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
        signal: AbortSignal.timeout(8_000),
        headers,
      });
  if (!response.ok) return `External research: UNAVAILABLE (HTTP ${response.status}). Do not invent the missing facts.`;
  const body = (await response.json()) as { title?: string; extract?: string; description?: string };
  if (!body.extract) return "External research returned no summary. Do not invent one.";
  return `External source Wikipedia, ${body.title || title}: ${body.extract.slice(0, 500)}`;
}

export async function buildDeploymentStatusReport(env: Env): Promise<string> {
  const [branch, sha, dirty] = await Promise.all([
    git(["rev-parse", "--abbrev-ref", "HEAD"]),
    git(["rev-parse", "--short", "HEAD"]),
    git(["status", "--porcelain"]),
  ]);
  const changed = dirty ? dirty.split("\n").filter(Boolean).length : 0;
  const vercelEnv = env.VERCEL_ENV?.trim() || (env.NODE_ENV === "production" ? "production" : "local");
  const vercelSha = env.VERCEL_GIT_COMMIT_SHA?.trim()?.slice(0, 7) || "";
  const vercelUrl = env.VERCEL_URL?.trim() || "www.synexus.pro";

  let prodHealth = "unprobed";
  let companionOta = "unavailable";
  try {
    const [otaRes, dashRes] = await Promise.all([
      fetch("https://www.synexus.pro/hera-companion/update.json", { signal: AbortSignal.timeout(5000) }),
      fetch("https://www.synexus.pro/api/wire/news?limit=1", { signal: AbortSignal.timeout(5000) }),
    ]);
    prodHealth = dashRes.ok ? `production API LIVE (HTTP ${dashRes.status})` : `production API HTTP ${dashRes.status}`;
    if (otaRes.ok) {
      const ota = (await otaRes.json().catch(() => null)) as { versionName?: string; versionCode?: number } | null;
      if (ota?.versionName) companionOta = `${ota.versionName} (code ${ota.versionCode ?? "?"})`;
    }
  } catch {
    prodHealth = "production probe timed out";
  }

  return [
    `SyNexus deployment status.`,
    `Runtime: ${vercelEnv} (${vercelUrl}${vercelSha ? ` · commit ${vercelSha}` : ""}).`,
    `Local repo: branch ${branch || "unknown"} at ${sha || "unknown"} (${changed} uncommitted paths).`,
    `Live check: ${prodHealth}. Companion OTA manifest: ${companionOta}.`,
    `Production deploys remain strictly owner-gated; nothing was deployed by this check.`,
  ].join(" ");
}

export async function buildOwnerDiagnosticsReport(env: Env, ownerUserId?: string): Promise<string> {
  const started = Date.now();
  const [deployment, brief, jobsSnap, proposals, instructions] = await Promise.all([
    buildDeploymentStatusReport(env).catch(() => "Deployment status unavailable."),
    collectOwnerBrief(env).catch(() => null),
    listOwnerJobsSynced(env, ownerUserId).catch(() => listOwnerJobs(ownerUserId)),
    listDeveloperProposals(env).catch(() => null),
    ownerUserId ? readOwnerInstructions(env, ownerUserId).catch(() => []) : Promise.resolve([]),
  ]);
  const integrations = integrationPresence(env);
  const configuredCount = integrations.filter((row) => row.configured).length;
  const missingRequired = integrations.filter((row) => row.required && !row.configured).map((row) => row.service);
  const lockdown = liveLockdownSnapshot(env);
  const openJobs = jobsSnap.jobs.filter((job) => !["completed", "cancelled", "failed"].includes(job.status));
  const pendingApprovals = jobsSnap.jobs.filter((job) => job.status === "awaiting_approval");
  const openProposals = (proposals ?? []).filter((p) => p.status === "proposed");

  const databaseReachable = Boolean(brief?.detail && /Database:\s*reachable/i.test(brief.detail));

  const issues: string[] = [];
  if (missingRequired.length) issues.push(`Missing required env: ${missingRequired.join(", ")}`);
  if (!databaseReachable) issues.push("Supabase Postgres brief query unreachable");
  if (jobsSnap.halted) issues.push("Developer job queue emergency stop is ACTIVE");
  if (pendingApprovals.length) issues.push(`${pendingApprovals.length} owner job(s) awaiting approval`);
  if (openProposals.length) issues.push(`${openProposals.length} developer proposal(s) awaiting review`);

  return [
    `Executive system diagnostics (${Date.now() - started}ms).`,
    `Supabase DB: ${databaseReachable ? "CONNECTED" : "UNREACHABLE"}.`,
    `Integrations: ${configuredCount}/${integrations.length} configured${missingRequired.length ? ` (missing required: ${missingRequired.join(", ")})` : " (all required present)"}.`,
    `Alexis & Trading: paper-only hard-off=${lockdown.hardOff}, live execution permitted=false.`,
    `Developer queue: ${openJobs.length} open jobs, ${pendingApprovals.length} awaiting approval, ${openProposals.length} open proposals, emergency stop=${jobsSnap.halted ? "ON" : "off"}.`,
    `Synchronized owner instructions: ${instructions.length} stored in Supabase.`,
    issues.length ? `Attention items: ${issues.join("; ")}.` : "No critical system problems detected.",
    deployment,
  ].join(" ");
}
