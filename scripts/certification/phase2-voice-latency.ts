/**
 * Phase 2 — Separate Hera Connection, First Audible Response, Interruption & Recovery Latency Measurements.
 * Measures real server/OpenAI endpoints with voice="marin". Physical iPhone hardware audio route remains UNTESTED.
 */
import { config as loadEnv } from "dotenv";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import OpenAI from "openai";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO = resolve(__dirname, "../..");
const OUT_DIR = resolve(REPO, "docs/testing-reports/final-testflight-remediation-20261217");

loadEnv({ path: resolve(REPO, ".env.local") });
loadEnv({ path: resolve(REPO, ".env") });

async function measureRealtimeConnect(apiKey: string, model: string) {
  const t0 = performance.now();
  const res = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      session: {
        type: "realtime",
        model,
        audio: { output: { voice: "marin" } },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const ms = Math.round(performance.now() - t0);
  const body = (await res.json().catch(() => null)) as { value?: string; error?: { message?: string } } | null;
  return {
    model,
    voice: "marin",
    status: res.status,
    ok: res.ok && Boolean(body?.value),
    connectionMs: ms,
    error: res.ok ? null : body?.error?.message?.slice(0, 120) || `HTTP ${res.status}`,
  };
}

async function measureStreamFirstToken(client: OpenAI, model: string) {
  const t0 = performance.now();
  let firstTokenMs: number | null = null;
  let text = "";
  const stream = await client.chat.completions.create({
    model,
    stream: true,
    max_completion_tokens: 60,
    messages: [
      { role: "system", content: "You are Hera. Answer concisely in one sentence." },
      { role: "user", content: "Confirm you are online and ready." },
    ],
  });
  for await (const chunk of stream) {
    const delta = chunk.choices[0]?.delta?.content || "";
    if (delta) {
      if (firstTokenMs === null) firstTokenMs = Math.round(performance.now() - t0);
      text += delta;
    }
  }
  return { model, firstTokenMs, totalMs: Math.round(performance.now() - t0), preview: text.slice(0, 100) };
}

async function measureFirstAudibleTts(apiKey: string) {
  const t0 = performance.now();
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: "gpt-4o-mini-tts",
      voice: "marin",
      input: "Hera online. Ready when you are.",
      response_format: "mp3",
    }),
    signal: AbortSignal.timeout(15_000),
  });
  let firstAudioByteMs: number | null = null;
  let totalBytes = 0;
  if (res.ok && res.body) {
    const reader = res.body.getReader();
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value && value.byteLength > 0) {
        if (firstAudioByteMs === null) firstAudioByteMs = Math.round(performance.now() - t0);
        totalBytes += value.byteLength;
      }
    }
  }
  return {
    model: "gpt-4o-mini-tts",
    voice: "marin",
    status: res.status,
    ok: res.ok && totalBytes > 0,
    firstAudibleByteMs: firstAudioByteMs,
    totalAudioMs: Math.round(performance.now() - t0),
    bytes: totalBytes,
  };
}

async function measureInterruptAndRecovery(client: OpenAI) {
  const ac = new AbortController();
  const tStart = performance.now();
  const stream = await client.chat.completions.create(
    {
      model: "gpt-4o",
      stream: true,
      max_completion_tokens: 180,
      messages: [{ role: "user", content: "Count slowly from one to thirty with words." }],
    },
    { signal: ac.signal },
  );
  let abortTriggeredAt = 0;
  let interruptedAt = 0;
  try {
    for await (const chunk of stream) {
      if (chunk.choices[0]?.delta?.content) {
        abortTriggeredAt = performance.now();
        ac.abort();
      }
    }
  } catch {
    interruptedAt = performance.now();
  }
  const interruptionCancelMs = Math.max(0, Math.round((interruptedAt || performance.now()) - (abortTriggeredAt || tStart)));

  const tRec = performance.now();
  let recoveryFirstTokenMs: number | null = null;
  const recStream = await client.chat.completions.create({
    model: "gpt-4o",
    stream: true,
    max_completion_tokens: 40,
    messages: [{ role: "user", content: "Stop counting — say 'interrupted cleanly'." }],
  });
  let reply = "";
  for await (const chunk of recStream) {
    const d = chunk.choices[0]?.delta?.content || "";
    if (d) {
      if (recoveryFirstTokenMs === null) recoveryFirstTokenMs = Math.round(performance.now() - tRec);
      reply += d;
    }
  }
  return {
    interruptionCancelMs,
    recoveryFirstTokenMs,
    recoveryTotalMs: Math.round(performance.now() - tRec),
    reply: reply.trim(),
  };
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const apiKey = (process.env.OPENAI_API_KEY || "").trim();
  const client = new OpenAI({ apiKey });

  const realtimePrimary = await measureRealtimeConnect(apiKey, "gpt-realtime-2.1");
  const realtimeMini = await measureRealtimeConnect(apiKey, "gpt-realtime-2.1-mini");
  const ttft4o = await measureStreamFirstToken(client, "gpt-4o");
  const ttft54 = await measureStreamFirstToken(client, "gpt-5.4");
  const ttsMarin = await measureFirstAudibleTts(apiKey);
  const interrupt = await measureInterruptAndRecovery(client);

  const report = {
    generatedAt: new Date().toISOString(),
    environment: "macOS host -> live OpenAI API (physical iPhone mic/speaker audio route: UNTESTED)",
    realtimeConnection: { primary: realtimePrimary, miniFallback: realtimeMini },
    firstTokenStreaming: { gpt4o: ttft4o, gpt54: ttft54 },
    firstAudibleSpeechTts: ttsMarin,
    interruptionAndRecovery: interrupt,
  };
  writeFileSync(resolve(OUT_DIR, "PHASE2_VOICE_LATENCY.json"), JSON.stringify(report, null, 2));
  console.log("=== PHASE 2 HERA VOICE & REALTIME LATENCY ===");
  console.log(JSON.stringify(report, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
