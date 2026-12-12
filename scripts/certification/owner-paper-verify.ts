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
    console.log(JSON.stringify({ sessionCreated: false }));
    return;
  }
  const headers = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };
  await fetch("http://127.0.0.1:5173/api/alexis/control", { method: "POST", headers, body: JSON.stringify({ action: "start" }) });
  const response = await fetch("http://127.0.0.1:5173/api/alexis/paper", {
    method: "POST",
    headers,
    body: JSON.stringify({ mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", amountSol: 0.04 }),
  });
  const json = await response.json().catch(() => ({})) as { fill?: { status?: string; note?: string }; error?: string };
  console.log(JSON.stringify({
    status: response.status,
    fillStatus: json.fill?.status ?? null,
    fillNote: json.fill?.note ? String(json.fill.note).slice(0, 280) : null,
    error: json.error ?? null,
  }));
  await fetch("http://127.0.0.1:5173/api/alexis/control", { method: "POST", headers, body: JSON.stringify({ action: "stop" }) });
  await client.auth.signOut();
}

void main();
