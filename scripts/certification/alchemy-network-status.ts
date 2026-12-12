import { readFileSync } from "node:fs";
import { probeAllAlchemyNetworks } from "../../lib/server/alchemy/client.js";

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
  const rows = await probeAllAlchemyNetworks(process.env);
  for (const row of rows) {
    console.log([row.network, row.configured ? "configured" : "missing", row.ok ? "ok" : "not-ok", row.reason].join("\t"));
  }
}

void main();
