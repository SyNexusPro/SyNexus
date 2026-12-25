/**
 * Streaming OpenAI Marin TTS for Hera lip-sync.
 * OPENAI_API_KEY stays server-side. ElevenLabs / browser voices are not used.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { requireHeraUser } from "../../../lib/server/heraGuard.js";
import { heraTtsModel } from "../../../lib/server/hera/modelDefaults.js";
import {
  HERA_APPROVED_TTS_INSTRUCTIONS,
  HERA_APPROVED_VOICE_ID,
} from "../../../src/config/heraApprovedVoice.js";

function readBody(req: IncomingMessage): Promise<{ text?: string }> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => {
      try {
        const raw = Buffer.concat(chunks).toString("utf8");
        resolve(raw ? (JSON.parse(raw) as { text?: string }) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on("error", reject);
  });
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
  res.end(JSON.stringify(body));
}

function writeNdjson(res: ServerResponse, row: unknown): void {
  res.write(`${JSON.stringify(row)}\n`);
}

async function openAiMarinSpeech(text: string): Promise<ArrayBuffer | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const envVoice = process.env.OPENAI_TTS_VOICE?.trim().toLowerCase();
  if (envVoice && envVoice !== HERA_APPROVED_VOICE_ID) {
    console.warn("[hera/voice-stream] refusing unauthorized TTS voice substitution; using Marin");
  }
  const res = await fetch("https://api.openai.com/v1/audio/speech", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: heraTtsModel(process.env),
      voice: HERA_APPROVED_VOICE_ID,
      instructions: process.env.OPENAI_TTS_INSTRUCTIONS?.trim() || HERA_APPROVED_TTS_INSTRUCTIONS,
      input: text.slice(0, 2500),
      speed: 1,
      response_format: "mp3",
    }),
  });
  if (!res.ok) return null;
  return res.arrayBuffer();
}

export async function handleHeraVoiceStream(req: IncomingMessage, res: ServerResponse): Promise<void> {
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

  const authed = await requireHeraUser(req, res, process.env);
  if (!authed) return;

  try {
    const body = await readBody(req);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) {
      sendJson(res, 400, { error: "text required" });
      return;
    }

    const audio = await openAiMarinSpeech(text);
    if (!audio) {
      sendJson(res, 501, {
        error: "Streaming TTS not configured",
        hint: "Set OPENAI_API_KEY",
        voice: HERA_APPROVED_VOICE_ID,
      });
      return;
    }

    res.writeHead(200, {
      "Content-Type": "application/x-ndjson",
      "Cache-Control": "no-store",
    });
    writeNdjson(res, {
      type: "audio",
      mp3: Buffer.from(audio).toString("base64"),
    });
    writeNdjson(res, { type: "done", text, voice: HERA_APPROVED_VOICE_ID });
    res.end();
  } catch (err) {
    console.error("[hera/voice-stream]", err);
    if (!res.headersSent) {
      sendJson(res, 500, { error: "Voice stream failed" });
      return;
    }
    writeNdjson(res, { type: "error", error: "Voice stream failed" });
    res.end();
  }
}

export function configureHeraVoiceStreamApi(
  server: ViteDevServer,
  env?: Record<string, string | undefined>,
): void {
  if (env) {
    for (const key of ["OPENAI_API_KEY", "OPENAI_TTS_MODEL", "OPENAI_TTS_VOICE", "OPENAI_TTS_INSTRUCTIONS"]) {
      const value = env[key];
      if (value && !process.env[key]) process.env[key] = value;
    }
  }
  useApiRoute(server, "/api/hera/voice-stream", async (req, res, next) => {
    const method = req.method;
    if (method !== "POST" && method !== "OPTIONS") {
      next();
      return;
    }
    await handleHeraVoiceStream(req, res);
  });
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleHeraVoiceStream(req, res);
}
