/**
 * Read-only OpenAI account model & endpoint compatibility probe for Phase 2.
 * Uses dotenv + OpenAI SDK; never prints any secret values.
 */
import { config as loadEnv } from "dotenv";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
loadEnv({ path: resolve(REPO, ".env.local") });
loadEnv({ path: resolve(REPO, ".env") });

async function main() {
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!apiKey) throw new Error("OPENAI_API_KEY missing");
  const client = new OpenAI({ apiKey });

  const list = await client.models.list();
  const ids = list.data.map((m) => m.id).sort();
  const interesting = ids.filter((id) =>
    /^(gpt-4o|gpt-5|gpt-6|gpt-realtime|gpt-live|text-embedding-3|whisper-1)/i.test(id),
  );
  console.log("Total account models:", ids.length);
  console.log("Chat/Realtime/Audio/Embedding models:\n" + interesting.join("\n"));

  // Probe realtime client_secrets endpoint with candidate realtime models to measure real startup latency
  const rtCandidates = interesting.filter((id) => /realtime/i.test(id));
  console.log("\nProbing Realtime client_secrets compatibility:");
  for (const model of ["gpt-realtime-2.1", "gpt-realtime-2", "gpt-realtime", ...rtCandidates].filter((v, i, a) => a.indexOf(v) === i).slice(0, 8)) {
    const t0 = Date.now();
    const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        session: {
          type: "realtime",
          model,
          output_modalities: ["audio"],
          audio: { output: { voice: "marin" } },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    });
    const ms = Date.now() - t0;
    const body = await res.text();
    const ok = res.ok;
    const msg = ok ? "OK (marin supported)" : body.slice(0, 140).replace(/\s+/g, " ");
    console.log(`  ${ok ? "PASS" : "FAIL"} ${res.status} ${String(ms).padStart(5)}ms  ${model.padEnd(32)} ${msg}`);
  }

  // Probe live session endpoint compatibility
  console.log("\nProbing OpenAI /v1/live/sessions compatibility:");
  for (const model of ["gpt-live-1.1", "gpt-live-1"]) {
    const t0 = Date.now();
    const res = await fetch("https://api.openai.com/v1/live/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model, voice: "marin" }),
      signal: AbortSignal.timeout(8_000),
    });
    const ms = Date.now() - t0;
    const body = await res.text();
    console.log(`  ${res.ok ? "PASS" : "FAIL"} ${res.status} ${String(ms).padStart(5)}ms  ${model.padEnd(32)} ${body.slice(0, 140).replace(/\s+/g, " ")}`);
  }

  // Probe chat completion startup latency on top available chat models
  console.log("\nProbing Chat completion latency:");
  for (const model of ["gpt-6.2-sol", "gpt-5.4", "gpt-5.4-mini", "gpt-4o", "gpt-4o-mini"]) {
    const t0 = Date.now();
    try {
      const r = await client.chat.completions.create({
        model,
        max_completion_tokens: 16,
        messages: [{ role: "user", content: "Reply with OK only." }],
      });
      console.log(`  PASS 200 ${String(Date.now() - t0).padStart(5)}ms  ${model.padEnd(18)} -> ${r.choices[0]?.message?.content?.trim()}`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message.slice(0, 120) : "error";
      console.log(`  FAIL     ${String(Date.now() - t0).padStart(5)}ms  ${model.padEnd(18)} -> ${msg}`);
    }
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
