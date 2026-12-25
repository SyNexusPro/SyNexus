/**
 * Server TTS for Hera hologram lip-sync (returns audio bytes).
 * OpenAI Marin only. Keys stay server-side and are never exposed to the client.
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

async function openAiTts(text: string): Promise<{ buffer: ArrayBuffer; contentType: string } | null> {
  const key = process.env.OPENAI_API_KEY?.trim();
  if (!key) return null;
  const envVoice = process.env.OPENAI_TTS_VOICE?.trim().toLowerCase();
  if (envVoice && envVoice !== HERA_APPROVED_VOICE_ID) {
    console.warn("[hera/tts] refusing unauthorized TTS voice substitution; using Marin");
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
  return { buffer: await res.arrayBuffer(), contentType: "audio/mpeg" };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type, Authorization",
    });
    return res.end();
  }
  if (req.method !== "POST") {
    res.writeHead(405, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "Method not allowed" }));
  }

  const authed = await requireHeraUser(req, res, process.env);
  if (!authed) return;

  try {
    const body = await readBody(req);
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "text required" }));
    }

    const audio = await openAiTts(text);
    if (!audio) {
      res.writeHead(501, { "Content-Type": "application/json" });
      return res.end(
        JSON.stringify({
          error: "Remote TTS not configured",
          hint: "Set OPENAI_API_KEY",
          voice: HERA_APPROVED_VOICE_ID,
        }),
      );
    }

    res.writeHead(200, {
      "Content-Type": audio.contentType,
      "Cache-Control": "no-store",
    });
    return res.end(Buffer.from(audio.buffer));
  } catch (err) {
    console.error("[hera/tts]", err);
    res.writeHead(500, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({ error: "TTS failed" }));
  }
}

export function configureHeraTtsApi(
  server: ViteDevServer,
  env?: Record<string, string | undefined>,
): void {
  if (env) {
        for (const key of ["OPENAI_API_KEY", "OPENAI_TTS_MODEL", "OPENAI_TTS_VOICE", "OPENAI_TTS_INSTRUCTIONS"]) {
      const value = env[key];
      if (value && !process.env[key]) process.env[key] = value;
    }
  }
  useApiRoute(server, "/api/hera/tts", async (req, res, next) => {
    const method = req.method;
    if (method !== "POST" && method !== "OPTIONS") {
      next();
      return;
    }
    await handler(req, res);
  });
}
