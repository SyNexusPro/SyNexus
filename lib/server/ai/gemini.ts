/**
 * Google Gemini — optional secondary LLM assist (server-side only).
 * Env: Gemini_API_Key (Vercel naming) or GEMINI_API_KEY.
 * Read-only model list + short text generation for paper research assist.
 * Never trades. OpenAI remains primary for Hera/Alexis when available.
 */
import { cacheGetJson, cacheSetJson, fetchWithRetry } from "../market/httpUtil.js";

const CACHE_TTL_MS = 60_000;

export type GeminiProbe = {
  ok: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE" | "NOT_CONFIGURED";
  modelCount: number | null;
  summary: string;
  liveTrading: false;
};

function isPlaceholder(value: string): boolean {
  return !value || value === "[SENSITIVE]" || value.startsWith("[SENSITIVE]");
}

export function geminiApiKey(env: Record<string, string | undefined> = process.env): string | null {
  const key = (env.GEMINI_API_KEY || env.Gemini_API_Key || "").trim();
  return !isPlaceholder(key) && key.length > 8 ? key : null;
}

export function geminiConfigured(env: Record<string, string | undefined> = process.env): boolean {
  return Boolean(geminiApiKey(env));
}

export async function probeGeminiModels(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<GeminiProbe> {
  const key = geminiApiKey(env);
  if (!key) {
    return {
      ok: false,
      freshness: "NOT_CONFIGURED",
      modelCount: null,
      summary: "Gemini: NOT_CONFIGURED — Gemini_API_Key / GEMINI_API_KEY absent locally (Vercel may still hold it).",
      liveTrading: false,
    };
  }
  const cacheKey = "gemini:models";
  const cached = cacheGetJson<GeminiProbe>(cacheKey, CACHE_TTL_MS);
  if (cached) return { ...cached, freshness: "CACHED" };

  try {
    const res = await fetchWithRetry(
      "https://generativelanguage.googleapis.com/v1beta/models",
      {
        headers: { accept: "application/json", "x-goog-api-key": key },
        timeoutMs: 15_000,
        retries: 1,
      },
      fetchImpl,
    );
    if (!res.ok) {
      return {
        ok: false,
        freshness: "UNAVAILABLE",
        modelCount: null,
        summary: `Gemini: UNAVAILABLE — HTTP ${res.status}.`,
        liveTrading: false,
      };
    }
    const body = (await res.json()) as { models?: unknown[] };
    const count = Array.isArray(body.models) ? body.models.length : 0;
    const out: GeminiProbe = {
      ok: count > 0,
      freshness: "LIVE",
      modelCount: count,
      summary: `[LIVE] Gemini models listed (${count}). Optional secondary assist only. No live trading.`,
      liveTrading: false,
    };
    cacheSetJson(cacheKey, out);
    return out;
  } catch (err) {
    return {
      ok: false,
      freshness: "UNAVAILABLE",
      modelCount: null,
      summary: `Gemini: UNAVAILABLE — ${err instanceof Error ? err.message : "error"}.`,
      liveTrading: false,
    };
  }
}

/** Short paper-only assist text. Returns UNAVAILABLE string on failure — never invents market numbers. */
export async function geminiPaperAssist(
  prompt: string,
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{ ok: boolean; text: string }> {
  const key = geminiApiKey(env);
  if (!key) return { ok: false, text: "Gemini assist UNAVAILABLE — not configured." };
  const clipped = prompt.replace(/\s+/g, " ").trim().slice(0, 1200);
  if (clipped.length < 8) return { ok: false, text: "Gemini assist UNAVAILABLE — empty prompt." };
  try {
    const res = await fetchWithRetry(
      "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent",
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-goog-api-key": key,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text:
                    "You assist SyNexus Alexis paper desk. Never invent prices, mints, or fills. " +
                    "If data is missing, say UNAVAILABLE. No live trading advice that executes orders.\n\n" +
                    clipped,
                },
              ],
            },
          ],
        }),
        timeoutMs: 20_000,
        retries: 0,
      },
      fetchImpl,
    );
    if (!res.ok) return { ok: false, text: `Gemini assist UNAVAILABLE — HTTP ${res.status}.` };
    const body = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = body.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
    if (!text.trim()) return { ok: false, text: "Gemini assist UNAVAILABLE — empty response." };
    return { ok: true, text: text.trim().slice(0, 2000) };
  } catch (err) {
    return {
      ok: false,
      text: `Gemini assist UNAVAILABLE — ${err instanceof Error ? err.message : "error"}.`,
    };
  }
}
