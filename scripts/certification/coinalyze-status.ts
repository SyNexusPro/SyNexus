import { readFileSync } from "node:fs";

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
  const key = (process.env.COINALYZE_API_KEY || "").trim();
  const base = (process.env.COINALYZE_API_URL || "https://api.coinalyze.net/v1").replace(/\/$/, "");
  if (!key) {
    console.log(JSON.stringify({ configured: false, status: null }));
    return;
  }
  const response = await fetch(`${base}/exchanges`, {
    headers: { api_key: key, accept: "application/json" },
    signal: AbortSignal.timeout(10000),
  });
  const remaining = response.headers.get("x-ratelimit-remaining") || response.headers.get("ratelimit-remaining");
  console.log(JSON.stringify({ configured: true, status: response.status, rateLimitRemaining: remaining }));
}

void main();
