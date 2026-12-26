/**
 * Hera voice session: GPT-Live-1 WebRTC (SDP exchanged on the server) with
 * Realtime fallback. OPENAI_API_KEY never leaves the server.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

import { HERA_CONVERSATION_INSTRUCTIONS, HERA_VOICE_INSTRUCTIONS } from "../../../src/lib/hera/heraPrompt.js";
import {
  HERA_OWNER_TOOL_LINE,
  HERA_OWNER_VOICE_TOOLS,
  HERA_TOOL_LINE,
  HERA_VOICE_TOOLS,
} from "../../../src/lib/hera/voiceToolSpec.js";
import { vadEagernessForPatience } from "../../../src/lib/hera/endpointing.js";
import { loadAlexusLearningBrief } from "../../../lib/server/hera/alexusLearning.js";
import { readHeraMind } from "../../../lib/server/hera/mindStore.js";
import { formatOwnerSessionContext } from "../../../lib/server/hera/ownerCharter.js";
import { collectOwnerBrief } from "../../../lib/server/owner/briefCollect.js";
import { readOwnerInstructions } from "../../../lib/server/owner/heraDirect.js";
import { listDeveloperProposals, spokenDeveloperReport } from "../../../lib/server/heraDeveloper/store.js";
import { requireHeraUser } from "../../../lib/server/heraGuard.js";
import { HERA_APPROVED_VOICE_ID } from "../../../src/config/heraApprovedVoice.js";
import type { TitanAuthPlan } from "../../../lib/server/titan/authPlan.js";
import {
  HERA_REALTIME_MODEL,
  heraTranscribeModel,
  liveModelLadder,
  realtimeModelLadder,
} from "../../../lib/server/hera/modelDefaults.js";

type Incoming = IncomingMessage & { body?: unknown };

let sessionEnv: Record<string, string | undefined> = process.env;

/** Skip recently-rejected/unavailable models for 5 minutes to avoid wasting cold-open round-trips. */
const unavailableModels = new Map<string, number>();
const MODEL_COOLDOWN_MS = 5 * 60_000;

function isModelCoolingDown(key: string): boolean {
  const until = unavailableModels.get(key);
  if (until == null) return false;
  if (Date.now() >= until) {
    unavailableModels.delete(key);
    return false;
  }
  return true;
}

function markModelUnavailable(key: string): void {
  unavailableModels.set(key, Date.now() + MODEL_COOLDOWN_MS);
}

function openaiRealtimeKey(): string {
  return sessionEnv.OPENAI_API_KEY?.trim() || process.env.OPENAI_API_KEY?.trim() || "";
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function realtimeModelName(): string {
  return process.env.OPENAI_REALTIME_MODEL?.trim() || HERA_REALTIME_MODEL;
}

function realtimeModelCandidates(): string[] {
  return realtimeModelLadder(process.env.OPENAI_REALTIME_MODEL);
}

function liveModelCandidates(): string[] {
  return liveModelLadder(process.env.OPENAI_LIVE_MODEL?.trim() || process.env.OPENAI_REALTIME_MODEL?.trim());
}

/** Server-side allowlist so a client cannot inject an arbitrary voice string. */
const ALLOWED_VOICES = new Set([
  "marin", "gleam", "coral", "shimmer", "sage", "alloy",
  "willow", "quartz", "delta", "halo", "bossa", "pearl",
  "cedar", "ash", "ballad", "echo", "verse", "ripple", "vesper",
  "stone", "meridian", "tempo", "beacon", "cinder",
]);

function voiceName(requested?: string): string {
  const asked = requested?.trim().toLowerCase();
  const envVoice = process.env.OPENAI_REALTIME_VOICE?.trim().toLowerCase();
  const unauthorizedAsk = Boolean(asked && asked !== HERA_APPROVED_VOICE_ID && asked !== "cedar");
  const unauthorizedEnv = Boolean(envVoice && envVoice !== HERA_APPROVED_VOICE_ID && envVoice !== "cedar");
  if (unauthorizedAsk || unauthorizedEnv || (asked && !ALLOWED_VOICES.has(asked) && asked !== "cedar")) {
    console.warn("[hera/session] refusing unauthorized voice substitution; using Marin");
  }
  return HERA_APPROVED_VOICE_ID;
}

const HERA_ANTI_REPEAT_LIVE =
  "Anti-repeat (mandatory): Never reuse the same opener, closer, catchphrase, or prior answer wording. " +
  "If they ask something similar again, add only the missing detail — do not restart the same spiel or re-introduce yourself.";

function liveInstructions(mind?: string, owner = false): string {
  const toolLine = owner ? HERA_OWNER_TOOL_LINE : HERA_TOOL_LINE;
  const base = `${HERA_CONVERSATION_INSTRUCTIONS}\n\n${toolLine}\n\n${HERA_ANTI_REPEAT_LIVE}\n\nSpoken voice: ${HERA_VOICE_INSTRUCTIONS}`;
  return mind?.trim() ? `${base}\n\n${mind.trim()}` : base;
}

async function mindForSession(auth: TitanAuthPlan): Promise<string> {
  const userId = auth.userId;
  if (!userId) return auth.owner ? formatOwnerSessionContext({}) : "";
  try {
    const owner = Boolean(auth.owner);
    const [mind, alexus, ownerCtx] = await Promise.all([
      Promise.race([
        readHeraMind(sessionEnv, userId, owner).then((value) => value.context || ""),
        new Promise<string>((resolve) => setTimeout(() => resolve(""), 650)),
      ]),
      Promise.race([
        loadAlexusLearningBrief(sessionEnv).catch(() => ""),
        new Promise<string>((resolve) => setTimeout(() => resolve(""), 700)),
      ]),
      owner
        ? Promise.race([
            (async () => {
              const [brief, proposals, instructions] = await Promise.all([
                collectOwnerBrief(sessionEnv)
                  .then((b) => b.prompt)
                  .catch(() => null),
                listDeveloperProposals(sessionEnv).catch(() => null),
                readOwnerInstructions(sessionEnv, userId).catch(() => []),
              ]);
              const developerReport = proposals ? spokenDeveloperReport(proposals) : null;
              return formatOwnerSessionContext({
                ownerBrief: brief,
                developerReport,
                ownerInstructions: instructions.map((row) => row.instruction),
              });
            })(),
            new Promise<string>((resolve) => setTimeout(() => resolve(formatOwnerSessionContext({})), 900)),
          ])
        : Promise.resolve(""),
    ]);
    return [ownerCtx, mind, alexus].filter((part) => typeof part === "string" && part.trim()).join("\n\n");
  } catch {
    return auth.owner ? formatOwnerSessionContext({}) : "";
  }
}

function vadEagerness(requestedPatience?: string): "low" | "medium" | "high" | "auto" {
  return vadEagernessForPatience(requestedPatience, process.env.HERA_VAD_EAGERNESS);
}

function realtimeSessionConfig(
  model = realtimeModelName(),
  requestedVoice?: string,
  requestedPatience?: string,
  mind?: string,
  owner = false,
) {
  const voice = voiceName(requestedVoice);
  return {
    type: "realtime" as const,
    model,
    instructions: liveInstructions(mind, owner),
    output_modalities: ["audio"] as const,
    // Do not send session.temperature — OpenAI client_secrets rejects it as unknown_parameter.
    audio: {
      input: {
        transcription: { model: heraTranscribeModel(process.env) },
        noise_reduction: { type: "near_field" },
        turn_detection: {
          type: "semantic_vad",
          eagerness: vadEagerness(requestedPatience),
          create_response: true,
          interrupt_response: true,
        },
      },
      // Do not send audio.output.instructions — OpenAI client_secrets rejects it.
      // Spoken delivery stays in top-level instructions via HERA_VOICE_INSTRUCTIONS.
      output: { voice },
    },
    tools: owner ? HERA_OWNER_VOICE_TOOLS : HERA_VOICE_TOOLS,
    tool_choice: "auto",
  };
}

function extractSecret(json: Record<string, unknown>): string {
  if (typeof json.value === "string" && json.value.trim()) return json.value.trim();
  const secret = json.client_secret;
  if (typeof secret === "string" && secret.trim()) return secret.trim();
  if (secret && typeof secret === "object" && typeof (secret as { value?: string }).value === "string") {
    return (secret as { value: string }).value.trim();
  }
  return "";
}

function sdpWithFinalLine(sdp: string): string {
  return sdp.endsWith("\n") ? sdp : `${sdp}\r\n`;
}

function extractTransportSdp(json: Record<string, unknown>): string {
  const transport = json.transport;
  if (transport && typeof transport === "object" && typeof (transport as { sdp?: string }).sdp === "string") {
    return (transport as { sdp: string }).sdp.trim();
  }
  if (typeof json.sdp === "string") return json.sdp.trim();
  return "";
}

function extractSessionId(json: Record<string, unknown>): string {
  const session = json.session;
  if (session && typeof session === "object" && typeof (session as { id?: string }).id === "string") {
    return (session as { id: string }).id.trim();
  }
  if (typeof json.id === "string") return json.id.trim();
  return "";
}

async function readJsonBody(req: Incoming): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === "object" && !Buffer.isBuffer(req.body)) {
    return req.body as Record<string, unknown>;
  }
  if (typeof req.body === "string" && req.body.trim()) {
    return JSON.parse(req.body) as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  await new Promise<void>((resolve, reject) => {
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve());
    req.on("error", reject);
  });
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw) as Record<string, unknown>;
}

async function createLiveSession(
  key: string,
  sdp: string,
  requestedVoice?: string,
  mind?: string,
  owner = false,
): Promise<{ sdp: string; sessionId: string; model: string; voice: string } | null> {
  const voice = voiceName(requestedVoice);
  // Prefer the tip Live model only on the hot path — sequential ladder was adding multi-second cold opens.
  const models = liveModelCandidates().slice(0, 1).filter((m) => !isModelCoolingDown(`live:${m}`));
  for (const model of models) {
    try {
      const upstream = await fetch("https://api.openai.com/v1/live/sessions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "OpenAI-Safety-Identifier": "synexus-hera-web",
        },
        signal: AbortSignal.timeout(1600),
        body: JSON.stringify({
          session: {
            model,
            instructions: `${liveInstructions(mind, owner)}\n\nListening first: never start speaking while they are talking or while a pause could be a thought still forming. Wait until the thought is clearly finished, and if they resume, stop and keep listening. Then answer-first: the first spoken sentence must answer their exact ask. No warm-up, no filler, no session-context recap, no tool narration. Answer a simple question yourself, out loud, once they have finished. Ask the client for help only when you need a live price, stored research, Alexus paper lessons, or a route quote. Do not announce that you are asking for help. Stay silent while waiting on a tool, then speak the answer.`,
            audio: { output: { voice } },
            delegation: { type: "client", acknowledgement_delay_ms: 100 },
          },
          transport: { type: "webrtc", sdp },
        }),
      });
      const json = (await upstream.json()) as Record<string, unknown>;
      if (!upstream.ok) {
        console.error("[hera/realtime-session] live sessions failed", model, upstream.status, json);
        if (upstream.status === 400 || upstream.status === 404) markModelUnavailable(`live:${model}`);
        // Hard fail → fall through to Realtime instead of burning another Live timeout.
        break;
      }
      const answer = extractTransportSdp(json);
      if (answer.startsWith("v=")) {
        return { sdp: sdpWithFinalLine(answer), sessionId: extractSessionId(json), model, voice };
      }
      console.error("[hera/realtime-session] live sessions missing SDP", model, json);
      break;
    } catch (err) {
      console.error("[hera/realtime-session] live sessions timed out", model, err);
      break;
    }
  }
  return null;
}

async function createRealtimeCall(
  key: string,
  sdp: string,
  requestedVoice?: string,
  requestedPatience?: string,
  mind?: string,
  owner = false,
): Promise<{ sdp: string; model: string } | null> {
  // Tip + one fallback only — full ladder was stacking multi-second timeouts on cold open.
  const allCandidates = realtimeModelCandidates();
  const healthy = allCandidates.filter((m) => !isModelCoolingDown(`rt:${m}`));
  const models = (healthy.length ? healthy : allCandidates).slice(0, 2);
  for (const [index, model] of models.entries()) {
    try {
      const fd = new FormData();
      fd.set("sdp", sdp);
      fd.set("session", JSON.stringify(realtimeSessionConfig(model, requestedVoice, requestedPatience, mind, owner)));
      const upstream = await fetch("https://api.openai.com/v1/realtime/calls", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "OpenAI-Safety-Identifier": "synexus-hera-web",
        },
        body: fd,
        signal: AbortSignal.timeout(index === 0 ? 5000 : 3500),
      });
      const body = await upstream.text();
      if (!upstream.ok) {
        console.error("[hera/realtime-session] realtime/calls failed", model, upstream.status, body.slice(0, 240));
        if (upstream.status === 404 || /model_not_found|does not exist/i.test(body)) markModelUnavailable(`rt:${model}`);
        if (upstream.status === 401 || upstream.status === 403) break;
        continue;
      }
      const answer = body.trim();
      if (answer.startsWith("v=")) {
        return { sdp: sdpWithFinalLine(answer), model };
      }
      try {
        const json = JSON.parse(body) as Record<string, unknown>;
        const nested = extractTransportSdp(json);
        if (nested.startsWith("v=")) return { sdp: sdpWithFinalLine(nested), model };
      } catch {
        /* not JSON */
      }
    } catch (err) {
      console.error("[hera/realtime-session] realtime/calls timed out", model, err);
    }
  }
  return null;
}

async function readUpstreamJson(upstream: Response): Promise<Record<string, unknown> | null> {
  const text = await upstream.text();
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    console.error(
      "[hera/realtime-session] non-JSON upstream",
      upstream.status,
      text.slice(0, 180),
    );
    return null;
  }
}

async function mintGaSecret(key: string, mind?: string, owner = false): Promise<{ secret: string; raw: Record<string, unknown> } | null> {
  const models = realtimeModelCandidates();
  for (const model of models) {
    const upstream = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        "OpenAI-Safety-Identifier": "synexus-hera-web",
      },
      body: JSON.stringify({ session: realtimeSessionConfig(model, undefined, undefined, mind, owner) }),
    });
    const json = await readUpstreamJson(upstream);
    if (!json) continue;
    if (!upstream.ok) {
      console.error("[hera/realtime-session] client_secrets failed", model, upstream.status, json);
      continue;
    }
    const secret = extractSecret(json);
    if (secret) return { secret, raw: { ...json, model } };
  }
  return null;
}

async function mintLegacySecret(key: string, mind?: string, owner = false): Promise<{ secret: string; raw: Record<string, unknown> } | null> {
  const model = process.env.OPENAI_REALTIME_MODEL?.trim() || HERA_REALTIME_MODEL;
  const voice = voiceName();
  const upstream = await fetch("https://api.openai.com/v1/realtime/sessions", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      "OpenAI-Beta": "realtime=v1",
      "OpenAI-Safety-Identifier": "synexus-hera-web",
    },
    body: JSON.stringify({
      model,
      modalities: ["audio", "text"],
      instructions: liveInstructions(mind, owner),
      voice,
      input_audio_transcription: { model: heraTranscribeModel(process.env) },
      turn_detection: {
        type: "semantic_vad",
        eagerness: vadEagerness(),
        create_response: true,
        interrupt_response: true,
      },
    }),
  });
  const json = await readUpstreamJson(upstream);
  if (!json) return null;
  if (!upstream.ok) {
    console.error("[hera/realtime-session] sessions failed", upstream.status, json);
    return null;
  }
  const secret = extractSecret(json);
  return secret ? { secret, raw: json } : null;
}

export async function handleHeraRealtimeSession(req: IncomingMessage, res: ServerResponse): Promise<void> {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    res.end();
    return;
  }
  if (req.method !== "POST") {
    sendJson(res, 405, { error: "Method not allowed" });
    return;
  }

  const key = openaiRealtimeKey();
  if (!key) {
    sendJson(res, 501, { error: "OPENAI_API_KEY not configured" });
    return;
  }

  const auth = await requireHeraUser(req, res, sessionEnv);
  if (!auth) return;

  try {
    let body: Record<string, unknown> = {};
    try {
      body = await readJsonBody(req);
    } catch {
      body = {};
    }
    const receivedSdp = typeof body.sdp === "string" ? body.sdp : "";
    // OpenAI rejects an offer whose final CRLF was removed. Validate on a trimmed
    // copy, then forward the original text with that line ending restored.
    const sdp = receivedSdp.endsWith("\n") ? receivedSdp : `${receivedSdp.replace(/\s+$/, "")}\r\n`;
    const requestedVoice = typeof body.voice === "string" ? body.voice : undefined;
    const requestedPatience = typeof body.patience === "string" ? body.patience.slice(0, 16) : undefined;
    const isOwner = Boolean(auth.owner);
    // Start mind gather immediately; do not block the first Live attempt on owner brief races.
    const mindPromise = mindForSession(auth);

    if (receivedSdp.trim().startsWith("v=0") && receivedSdp.includes("m=audio")) {
      const voice = voiceName(requestedVoice);
      // Race mind with a tight budget so a slow owner brief cannot stall cold open;
      // if it misses the budget, still inject the owner charter so owner identity never drops.
      const mind = await Promise.race([
        mindPromise,
        new Promise<string>((resolve) => setTimeout(() => resolve(isOwner ? formatOwnerSessionContext({}) : ""), 550)),
      ]);
      // Race Live vs Realtime on the same offer and take the first success.
      // Sequential fallback stacked a 1.6s Live timeout on top of a 5s
      // Realtime attempt — the main server-side cold-open delay on phones.
      type Winner =
        | { mode: "live"; live: NonNullable<Awaited<ReturnType<typeof createLiveSession>>> }
        | { mode: "realtime"; realtime: NonNullable<Awaited<ReturnType<typeof createRealtimeCall>>> };
      const winner = await new Promise<Winner | null>((resolve) => {
        let settled = false;
        let pending = 2;
        const done = (value: Winner | null) => {
          if (settled) return;
          if (value) {
            settled = true;
            resolve(value);
          } else if (--pending === 0) {
            resolve(null);
          }
        };
        createLiveSession(key, sdp, voice, mind, isOwner)
          .then((live) => done(live ? { mode: "live", live } : null))
          .catch(() => done(null));
        createRealtimeCall(key, sdp, voice, requestedPatience, mind, isOwner)
          .then((realtime) => done(realtime ? { mode: "realtime", realtime } : null))
          .catch(() => done(null));
      });
      if (winner?.mode === "live") {
        const { live } = winner;
        sendJson(res, 200, {
          mode: "live",
          owner: isOwner,
          model: live.model,
          voice: live.voice,
          session: { id: live.sessionId },
          transport: { type: "webrtc", sdp: live.sdp },
        });
        return;
      }
      if (winner?.mode === "realtime") {
        const { realtime } = winner;
        sendJson(res, 200, {
          mode: "realtime",
          owner: isOwner,
          model: realtime.model,
          voice,
          transport: { type: "webrtc", sdp: realtime.sdp },
        });
        return;
      }
      sendJson(res, 502, { error: "Voice session unavailable" });
      return;
    }
    const mind = await mindPromise;

    const minted = (await mintGaSecret(key, mind, isOwner)) ?? (await mintLegacySecret(key, mind, isOwner));
    if (!minted) {
      sendJson(res, 502, { error: "Realtime session unavailable" });
      return;
    }
    sendJson(res, 200, {
      mode: "realtime",
      value: minted.secret,
      client_secret: { value: minted.secret },
      model:
        (typeof minted.raw.model === "string" && minted.raw.model.trim()) || realtimeModelName(),
      voice: voiceName(),
      expires_at:
        (minted.raw.expires_at as number | undefined) ??
        (minted.raw.client_secret as { expires_at?: number } | undefined)?.expires_at,
    });
  } catch (err) {
    console.error("[hera/realtime-session]", err);
    sendJson(res, 502, { error: "Realtime session failed" });
  }
}

export function configureHeraRealtimeSessionApi(
  server: ViteDevServer,
  env?: Record<string, string | undefined>,
): void {
  if (env) sessionEnv = { ...process.env, ...env };
  if (env) {
    for (const key of [
      "OPENAI_API_KEY",
      "OPENAI_LIVE_MODEL",
      "OPENAI_REALTIME_MODEL",
      "OPENAI_REALTIME_VOICE",
    ]) {
      const value = env[key]?.trim();
      if (value) process.env[key] = value;
    }
  }
  const heraSession: ConnectHandler = async (req, res, next) => {
    const method = req.method;
    if (method !== "POST" && method !== "OPTIONS") {
      next();
      return;
    }
    await handleHeraRealtimeSession(req, res);
  };
  useApiRoute(server, "/api/hera/realtime-session", heraSession);
  useApiRoute(server, "/api/hera/session", heraSession);
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleHeraRealtimeSession(req, res);
}
