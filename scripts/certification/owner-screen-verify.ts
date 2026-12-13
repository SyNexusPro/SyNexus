import { readFileSync } from "node:fs";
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
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const signed = await client.auth.signInWithPassword({
    email: process.env.SYNEXUS_OWNER_EMAIL || "",
    password: process.env.SYNEXUS_OWNER_PASSWORD || "",
  });
  const token = signed.data.session?.access_token;
  if (!token) {
    console.log(JSON.stringify({ sessionCreated: false, error: signed.error?.message ?? null }));
    return;
  }
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  const post = async (path: string, body: unknown) => {
    const response = await fetch(`http://127.0.0.1:5173${path}`, { method: "POST", headers, body: JSON.stringify(body) });
    const json = await response.json().catch(() => ({})) as Record<string, unknown>;
    const session = json.session as { status?: string; customerRules?: { emergencyStop?: boolean } } | undefined;
    const fill = json.fill as { status?: string; note?: string } | undefined;
    console.log(JSON.stringify({
      path,
      status: response.status,
      sessionStatus: session?.status ?? null,
      emergencyStop: session?.customerRules?.emergencyStop ?? null,
      allowed: json.allowed ?? null,
      detail: typeof json.detail === "string" ? json.detail.slice(0, 240) : null,
      fillStatus: fill?.status ?? null,
      fillNote: fill?.note ? String(fill.note).slice(0, 240) : null,
      error: json.error ?? null,
    }));
  };
  await post("/api/alexis/config", { customerRules: { emergencyStop: false } });
  await post("/api/alexis/control", { action: "start" });
  await post("/api/alexis/screen", { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", symbol: "BONK", amountSol: 0.05 });
  await post("/api/alexis/paper", { mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amountSol: 0.05 });
  await post("/api/alexis/control", { action: "stop" });
  await client.auth.signOut();
}

void main();
