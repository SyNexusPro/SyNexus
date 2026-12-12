import { readFileSync, writeFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";

for (const line of readFileSync(".env.local", "utf8").split("\n")) {
  const trimmed = line.trim();
  if (!trimmed || trimmed.startsWith("#") || !trimmed.includes("=")) continue;
  const i = trimmed.indexOf("=");
  const key = trimmed.slice(0, i).trim();
  let value = trimmed.slice(i + 1).trim();
  if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
  if (!process.env[key]) process.env[key] = value;
}

async function main() {
  const url = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "";
  const key = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || "";
  const email = process.env.SYNEXUS_OWNER_EMAIL || "";
  const password = process.env.SYNEXUS_OWNER_PASSWORD || "";
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await client.auth.signInWithPassword({ email, password });
  const token = signed.data.session?.access_token ?? null;
  const rows: unknown[] = [{ signInError: signed.error ? signed.error.message : null, sessionCreated: Boolean(token) }];
  if (!token) {
    console.log(JSON.stringify(rows));
    return;
  }
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(`http://127.0.0.1:5173${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    const session = json.session as { status?: string; mode?: string; engine?: { liveEnabled?: boolean } } | undefined;
    rows.push({
      method,
      path,
      status: response.status,
      error: typeof json.error === "string" ? json.error : null,
      sessionStatus: session?.status ?? null,
      mode: session?.mode ?? null,
      liveEnabled: session?.engine?.liveEnabled ?? null,
      allowed: typeof json.allowed === "boolean" ? json.allowed : null,
      detail: typeof json.detail === "string" ? json.detail.slice(0, 180) : null,
      keys: Object.keys(json).slice(0, 12),
    });
    return json;
  };

  await call("GET", "/api/owner/intelligence");
  await call("POST", "/api/owner/intelligence", { action: "scan_once" });
  await call("POST", "/api/owner/intelligence", { action: "start_monitor" });
  await call("POST", "/api/owner/intelligence", { action: "stop_monitor" });
  await call("GET", "/api/owner/integrations");
  await call("GET", "/api/alexis/session");
  await call("GET", "/api/alexis/lockdown");
  await call("GET", "/api/alexis/legion");
  await call("GET", "/api/alexis/specialists");
  await call("GET", "/api/alexis/workers");
  await call("GET", "/api/alexis/sandbox");
  await call("GET", "/api/alexis/observability");
  await call("GET", "/api/alexis/memory");
  await call("GET", "/api/alexis/division");
  await call("GET", "/api/alexis/a2a");
  await call("POST", "/api/alexis/config", { mode: "paper", risk: { budgetSol: 1, stopLossPct: 12, takeProfitPct: 25 } });
  await call("POST", "/api/alexis/control", { action: "start" });
  await call("POST", "/api/alexis/control", { action: "pause" });
  await call("POST", "/api/alexis/control", { action: "start" });
  await call("POST", "/api/alexis/screen", { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", amountSol: 0.05 });
  await call("POST", "/api/alexis/paper", { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amountSol: 0.05 });
  await call("POST", "/api/alexis/briefing", { question: "Alexis operational status" });
  await call("POST", "/api/alexis/learn", { topic: "paper", lesson: "Completion verification recorded a paper lesson.", source: "paper_fill" });
  await call("POST", "/api/alexis/a2a", { fromAgentId: "D10-W01", toAgentId: "hera", kind: "intel", body: "Owner verification message." });
  await call("POST", "/api/alexis/division", { action: "scan_once" });
  await call("POST", "/api/alexis/control", { action: "emergency_stop" });
  await call("POST", "/api/alexis/config", { customerRules: { emergencyStop: false } });
  await call("POST", "/api/alexis/control", { action: "stop" });
  writeFileSync("/tmp/owner-dashboard-verify.json", JSON.stringify(rows, null, 2));
  console.log(JSON.stringify(rows, null, 2));
  await client.auth.signOut();
}

void main();
