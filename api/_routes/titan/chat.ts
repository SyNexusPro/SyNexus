import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import { buildTitanSystemPrompt, resolveDefaultCommanderPersona, type TitanPromptInput } from "../../../lib/server/titan/prompt.js";
import { collectOwnerBrief } from "../../../lib/server/owner/briefCollect.js";
import { resolveTitanAuthPlan } from "../../../lib/server/titan/authPlan.js";
import { guardTitanServerMessage } from "../../../lib/server/titan/sanitize.js";
import { redactWalletSecrets } from "../../../src/lib/securityBot/walletSecretPolicy.js";
import { titanCacheGet, titanCacheSet } from "../../../lib/server/titan/responseCache.js";
import { fetchLiveSolanaWatchlist, needsLiveMarketFetch } from "../../../lib/server/titan/liveMarketBrief.js";
import { needsDeeperReasoning } from "../../../src/lib/hera/questionDepth.js";
import {
  fetchVerifiedTokenSnapshot,
  needsLiveTokenFetch,
  resolveLiveTokenQuery,
} from "../../../lib/server/titan/liveTokenIntel.js";
import {
  formatLaunchWatchBrief,
  needsLaunchWatchFetch,
  scanLaunchWatch,
} from "../../../lib/server/titan/launchWatchScan.js";
import { loadAlexusLearningBrief } from "../../../lib/server/hera/alexusLearning.js";
import { readHeraMind, savePersonalNote } from "../../../lib/server/hera/mindStore.js";
import { personalNoteFromUtterance } from "../../../lib/server/hera/unifiedMind.js";
import { traceHera, type TokenUsage } from "../../../lib/server/hera/aiTrace.js";
import { formatMemoryHits, recallMemory, rememberText } from "../../../lib/server/hera/memory.js";
import { coordinateResearch } from "../../../lib/server/hera/researchAgents.js";
import { planHeraResearch, researchHeraQuestion } from "../../../lib/server/hera/intelligenceRouter.js";
import { saveOwnerDecision } from "../../../lib/server/hera/systemAwareness.js";
import { readOwnerInstructions } from "../../../lib/server/owner/heraDirect.js";
import { fetchVenueDeskBrief, needsVenueDesk } from "../../../lib/server/hera/venueDesk.js";
import {
  HERA_CHAT_MODEL,
  HERA_CHAT_MODEL_FREE,
  HERA_REASONING_MODEL,
} from "../../../lib/server/hera/modelDefaults.js";

export type TitanChatRequestBody = TitanPromptInput & {
  message: string;
  history?: { role: "user" | "assistant"; content: string }[];
};

type TitanEnv = Record<string, string | undefined>;

const rateLimit = new Map<string, { count: number; resetAt: number }>();

function readRequestBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    req.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  if (typeof forwarded === "string") return forwarded.split(",")[0]?.trim() || "unknown";
  return req.socket.remoteAddress ?? "unknown";
}

function checkRateLimit(
  key: string,
  plan: "FREE" | "PRO",
): { ok: true } | { ok: false; retryAfterSec: number } {
  const limit = plan === "PRO" ? 180 : 40;
  const windowMs = 60 * 60 * 1000;
  const now = Date.now();
  const entry = rateLimit.get(key);
  if (!entry || now >= entry.resetAt) {
    rateLimit.set(key, { count: 1, resetAt: now + windowMs });
    return { ok: true };
  }
  if (entry.count >= limit) {
    return { ok: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  entry.count += 1;
  return { ok: true };
}

type LlmEndpoint = {
  apiKey: string;
  baseUrl: string;
  model: string;
  maxTokens: number;
};

function openaiBase(env: TitanEnv): string {
  const base = (env.OPENAI_API_BASE?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
  // Groq and other non-OpenAI hosts are not used.
  if (/groq\.com/i.test(base)) return "https://api.openai.com/v1";
  return base;
}

function isOpenAiModelName(model: string): boolean {
  return !/groq|gpt-oss|llama|mixtral|gemma/i.test(model);
}

function pickOpenAiModel(env: TitanEnv, plan: "FREE" | "PRO"): string {
  const candidates =
    plan === "PRO"
      ? [
          env.HERA_OPENAI_MODEL,
          env.OPENAI_MODEL_HERA,
          env.OPENAI_MODEL_PRO,
          env.OPENAI_MODEL,
          env.TITAN_MODEL_PRO,
          env.TITAN_MODEL,
        ]
      : [
          env.OPENAI_MODEL_FREE,
          env.OPENAI_MODEL,
          env.HERA_OPENAI_MODEL,
          env.TITAN_MODEL_FREE,
          env.TITAN_MODEL,
        ];
  for (const raw of candidates) {
    const model = raw?.trim();
    if (model && isOpenAiModelName(model)) return model;
  }
  // Keep Hera on the current OpenAI generation even when env pins are absent.
  return plan === "PRO" ? HERA_CHAT_MODEL : HERA_CHAT_MODEL_FREE;
}

/** OpenAI only. No Groq / Titan proxy path. */
function resolveLlmConfig(env: TitanEnv, plan: "FREE" | "PRO" = "FREE", fastMode = false): LlmEndpoint {
  const apiKey = env.OPENAI_API_KEY?.trim() || "";
  const baseUrl = openaiBase(env);
  const model = pickOpenAiModel(env, plan);
  const defaultMax = fastMode
    ? plan === "PRO"
      ? 900
      : 720
    : plan === "PRO"
      ? 2200
      : 1600;
  const maxTokens = Math.min(
    fastMode ? 1200 : 2800,
    Math.max(
      fastMode ? 280 : 400,
      Number(
        plan === "PRO"
          ? env.TITAN_MAX_TOKENS_PRO ?? env.TITAN_MAX_TOKENS ?? defaultMax
          : env.TITAN_MAX_TOKENS ?? defaultMax,
      ) || defaultMax,
    ),
  );
  return { apiKey, baseUrl, model, maxTokens };
}

function resolveHeraOpenAi(env: TitanEnv, plan: "FREE" | "PRO"): LlmEndpoint | null {
  const endpoint = resolveLlmConfig(env, plan, false);
  if (!endpoint.apiKey) return null;
  if (plan === "PRO" || env.HERA_OPENAI_MODEL?.trim() || env.OPENAI_MODEL_HERA?.trim()) {
    return {
      ...endpoint,
      model:
        env.HERA_OPENAI_MODEL?.trim() ||
        env.OPENAI_MODEL_HERA?.trim() ||
        endpoint.model,
      maxTokens: plan === "PRO" ? 2200 : 1800,
    };
  }
  return endpoint;
}

function resolveReasoningEndpoint(env: TitanEnv, plan: "FREE" | "PRO"): LlmEndpoint | null {
  const apiKey = env.OPENAI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.HERA_REASONING_MODEL?.trim() || HERA_REASONING_MODEL;
  if (!isOpenAiModelName(model)) return null;
  const current = resolveHeraOpenAi(env, plan);
  if (current?.model === model) return null;
  return {
    apiKey,
    baseUrl: openaiBase(env),
    model,
    maxTokens: plan === "PRO" ? 2800 : 2000,
  };
}

function resolveChatEndpoint(
  env: TitanEnv,
  body: TitanChatRequestBody,
): { primary: LlmEndpoint; fallback: LlmEndpoint | null } {
  const openai = resolveHeraOpenAi(env, body.plan) ?? resolveLlmConfig(env, body.plan, body.fastMode === true);
  // Resilient fallback if the configured tip model is unavailable or transiently fails; never called on normal success.
  const fallback =
    openai.apiKey && openai.model !== "gpt-4o"
      ? { ...openai, model: "gpt-4o" }
      : null;
  return { primary: openai, fallback };
}

/** Grounded temperature: analytical/market turns stay sharp; open conversation stays warm. */
function resolveTemperature(
  plan: "FREE" | "PRO",
  fastMode = false,
  intentHint?: TitanPromptInput["intentHint"],
): number {
  if (
    intentHint === "trade_decision" ||
    intentHint === "token_lookup" ||
    intentHint === "comparison" ||
    intentHint === "market_movers" ||
    intentHint === "launch_watch"
  ) {
    return 0.35;
  }
  if (intentHint === "strategy" || intentHint === "explain") {
    return 0.45;
  }
  if (fastMode) return 0.55;
  return plan === "PRO" ? 0.65 : 0.6;
}

function recentAssistantSnippets(
  history: { role: "user" | "assistant"; content: string }[],
): string[] {
  return history
    .filter((t) => t.role === "assistant")
    .slice(-4)
    .map((t) => {
      const compact = t.content.replace(/\s+/g, " ").trim();
      const firstLine = compact.split(/(?<=[.!?])\s/)[0] ?? compact;
      return firstLine.slice(0, 180);
    })
    .filter(Boolean);
}

function sanitizeMessage(text: string): string {
  return text.trim().slice(0, 4000);
}

function validateBody(raw: unknown): TitanChatRequestBody | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  const message = typeof body.message === "string" ? sanitizeMessage(body.message) : "";
  if (!message) return null;

  const titanBotName =
    typeof body.titanBotName === "string" && body.titanBotName.trim()
      ? body.titanBotName.trim().slice(0, 40)
      : resolveDefaultCommanderPersona();
  const operatorName =
    typeof body.operatorName === "string" ? body.operatorName.trim().slice(0, 60) : "there";
  // Client-claimed plan is ignored — resolved from auth on the server.
  const plan = "FREE" as const;
  const alertCount = typeof body.alertCount === "number" ? Math.max(0, body.alertCount) : 0;
  const watchlistCount = typeof body.watchlistCount === "number" ? Math.max(0, body.watchlistCount) : 0;
  const feedSource = body.feedSource === "mock" ? "mock" : "live";
  const marketBrief =
    typeof body.marketBrief === "string" ? body.marketBrief.slice(0, 8000) : "No market data.";
  const moversBrief =
    typeof body.moversBrief === "string" && body.moversBrief.trim()
      ? body.moversBrief.trim().slice(0, 4000)
      : null;
  const tokenIntel =
    typeof body.tokenIntel === "string" && body.tokenIntel.trim()
      ? body.tokenIntel.trim().slice(0, 2000)
      : null;

  const operatorBrief =
    typeof body.operatorBrief === "string" && body.operatorBrief.trim()
      ? body.operatorBrief.trim().slice(0, 800)
      : null;

  const connectedWalletBrief =
    typeof body.connectedWalletBrief === "string" && body.connectedWalletBrief.trim()
      ? body.connectedWalletBrief.trim().slice(0, 1600)
      : null;

  const sentinelBrief =
    typeof body.sentinelBrief === "string" && body.sentinelBrief.trim()
      ? body.sentinelBrief.trim().slice(0, 2000)
      : null;

  const watchlistBrief =
    typeof body.watchlistBrief === "string" && body.watchlistBrief.trim()
      ? body.watchlistBrief.trim().slice(0, 1200)
      : null;

  const intentValues = new Set([
    "trade_decision",
    "comparison",
    "token_lookup",
    "strategy",
    "life_counsel",
    "explain",
    "market_movers",
    "launch_watch",
    "general",
  ]);
  const intentHint =
    typeof body.intentHint === "string" && intentValues.has(body.intentHint)
      ? (body.intentHint as TitanPromptInput["intentHint"])
      : null;

  let memory: TitanPromptInput["memory"] = null;
  if (body.memory && typeof body.memory === "object") {
    const m = body.memory as Record<string, unknown>;
    memory = {
      favoriteSymbols: Array.isArray(m.favoriteSymbols)
        ? m.favoriteSymbols.filter((s) => typeof s === "string").slice(0, 12)
        : [],
      riskTolerance: typeof m.riskTolerance === "string" ? m.riskTolerance.slice(0, 24) : "balanced",
      tradingNotes: typeof m.tradingNotes === "string" ? m.tradingNotes.slice(0, 500) : "",
    };
  }

  const history = Array.isArray(body.history)
    ? body.history
        .filter(
          (item): item is { role: "user" | "assistant"; content: string } =>
            !!item &&
            typeof item === "object" &&
            (item as { role?: string }).role !== undefined &&
            ((item as { role?: string }).role === "user" ||
              (item as { role?: string }).role === "assistant") &&
            typeof (item as { content?: string }).content === "string",
        )
        .slice(-20)
        .map((item) => ({
          role: item.role,
          content: item.content.trim().slice(0, 2500),
        }))
        .filter((item) => item.content)
    : [];

  const fastMode = body.fastMode === true;
  const spokenReply = body.spokenReply === true;

  const replyLanguage =
    typeof body.replyLanguage === "string" && body.replyLanguage.trim()
      ? body.replyLanguage.trim().slice(0, 24)
      : "en";

  const hostTimeZone =
    typeof body.hostTimeZone === "string" && /^[A-Za-z0-9_/+-]{3,64}$/.test(body.hostTimeZone.trim())
      ? body.hostTimeZone.trim()
      : null;

  const focusMint =
    typeof body.focusMint === "string" && /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(body.focusMint.trim())
      ? body.focusMint.trim()
      : null;
  const focusSymbol =
    typeof body.focusSymbol === "string" && /^[A-Za-z0-9]{2,16}$/.test(body.focusSymbol.trim())
      ? body.focusSymbol.trim().toUpperCase()
      : null;

  const research = Array.isArray(body.research) ? body.research.slice(0, 20) : null;

  return {
    message,
    operatorName,
    titanBotName,
    plan,
    alertCount,
    watchlistCount,
    feedSource,
    marketBrief,
    moversBrief,
    operatorBrief,
    connectedWalletBrief,
    sentinelBrief,
    watchlistBrief,
    intentHint,
    tokenIntel,
    memory,
    history,
    fastMode,
    spokenReply,
    replyLanguage,
    hostTimeZone,
    focusMint,
    focusSymbol,
    research,
    recentAssistantSnippets: recentAssistantSnippets(history),
    liveLaunchData: null,
  };
}

/** Newer OpenAI models reject `max_tokens` — use `max_completion_tokens`. */
function completionBudget(max: number): { max_completion_tokens: number } {
  return { max_completion_tokens: max };
}

/** Tip-of-line chat models only accept default sampling (temperature=1). */
function supportsCustomSampling(model: string): boolean {
  return !/gpt-5|gpt-6|o[1-9]|astra|sol|terra|luna|realtime|live/i.test(model);
}

function samplingFields(model: string, temperature: number): Record<string, number> {
  if (!supportsCustomSampling(model)) return {};
  return {
    temperature,
    presence_penalty: 0.2,
    frequency_penalty: 0.28,
  };
}

/** Ping OpenAI once so the first real chat token arrives faster. */
async function pingLlmEndpoint(endpoint: LlmEndpoint): Promise<{ ok: boolean; status?: number }> {
  try {
    // Keep the warm call tiny but valid — some providers reject max_tokens: 1.
    const response = await fetch(`${endpoint.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${endpoint.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: endpoint.model,
        stream: false,
        ...completionBudget(8),
        ...samplingFields(endpoint.model, 0),
        messages: [
          { role: "system", content: "ok" },
          { role: "user", content: "ping" },
        ],
      }),
    });
    return { ok: response.ok, status: response.status };
  } catch {
    return { ok: false };
  }
}

export async function warmTitanLlm(env: TitanEnv): Promise<{ ok: boolean; status?: number }> {
  const { primary } = resolveChatEndpoint(env, { plan: "FREE", fastMode: true, message: "ping" });
  if (!primary.apiKey) return { ok: false };
  return pingLlmEndpoint(primary);
}

export async function handleTitanWarm(
  req: IncomingMessage,
  res: ServerResponse,
  env: TitanEnv,
): Promise<void> {
  const ready = !!env.OPENAI_API_KEY?.trim();
  if (!ready) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: false, error: "llm_unavailable" }));
    return;
  }

  if (req.method === "GET" || req.method === "HEAD") {
    res.statusCode = 204;
    res.end();
    return;
  }

  if (req.method === "POST") {
    const result = await warmTitanLlm(env);
    res.statusCode = result.ok ? 204 : 502;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(result.ok ? { ok: true } : { ok: false, error: "warm_failed", upstream: result.status ?? null }));
    return;
  }

  res.statusCode = 405;
  res.setHeader("Content-Type", "application/json");
  res.end(JSON.stringify({ error: "Method not allowed" }));
}

async function* streamChatCompletions(
  endpoint: LlmEndpoint,
  messages: { role: "system" | "user" | "assistant"; content: string }[],
  plan: "FREE" | "PRO",
  fastMode: boolean,
  intentHint?: TitanPromptInput["intentHint"],
  onUsage?: (usage: TokenUsage) => void,
): AsyncGenerator<string, void, unknown> {
  if (!endpoint.apiKey) throw new Error("llm_unavailable");

  const response = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${endpoint.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: endpoint.model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      ...completionBudget(endpoint.maxTokens),
      ...samplingFields(endpoint.model, resolveTemperature(plan, fastMode, intentHint)),
    }),
  });

  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(`llm_error:${response.status}:${detail.slice(0, 200)}`);
  }

  const reader = response.body?.getReader();
  if (!reader) throw new Error("llm_stream_unavailable");

  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";

    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") return;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: { delta?: { content?: string } }[];
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        if (parsed.usage && onUsage) {
          onUsage({
            inputTokens: parsed.usage.prompt_tokens,
            outputTokens: parsed.usage.completion_tokens,
          });
        }
        const delta = parsed.choices?.[0]?.delta?.content;
        if (delta) yield delta;
      } catch {
        /* ignore malformed chunks */
      }
    }
  }
}

async function* streamOpenAiChat(
  body: TitanChatRequestBody,
  env: TitanEnv,
  onUsage?: (usage: TokenUsage, model: string) => void,
): AsyncGenerator<string, void, unknown> {
  const fastMode = body.fastMode === true;
  const { primary, fallback } = resolveChatEndpoint(env, body);
  if (!primary.apiKey) throw new Error("llm_unavailable");
  const reasoning = needsDeeperReasoning(body.message, body.intentHint)
    ? resolveReasoningEndpoint(env, body.plan)
    : null;

  const system = buildTitanSystemPrompt(body);
  const messages = [
    { role: "system" as const, content: system },
    ...(body.history ?? []).map((turn) => ({ role: turn.role, content: turn.content })),
    { role: "user" as const, content: body.message },
  ];

  const chain = [reasoning, primary, fallback].filter((item): item is LlmEndpoint => Boolean(item?.apiKey));
  let lastError: unknown = new Error("llm_unavailable");
  for (const endpoint of chain) {
    try {
      yield* streamChatCompletions(endpoint, messages, body.plan, fastMode, body.intentHint, (usage) => onUsage?.(usage, endpoint.model));
      return;
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError;
}

export async function handleTitanChatStream(
  req: IncomingMessage,
  res: ServerResponse,
  env: TitanEnv,
): Promise<void> {
  if (req.method !== "POST") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Method not allowed" }));
    return;
  }

  let parsed: TitanChatRequestBody | null;
  try {
    parsed = validateBody(JSON.parse(await readRequestBody(req)));
  } catch {
    parsed = null;
  }

  if (!parsed) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "Invalid request" }));
    return;
  }

  const inputGuard = guardTitanServerMessage(parsed.message);
  if (!inputGuard.ok) {
    res.statusCode = 400;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "blocked_content", reason: inputGuard.reason }));
    return;
  }
  parsed.message = redactWalletSecrets(parsed.message, 4000);
  if (parsed.history?.length) {
    parsed.history = parsed.history.map((turn) => ({
      ...turn,
      content: redactWalletSecrets(turn.content, 4000),
    }));
  }

  const auth = await resolveTitanAuthPlan(req, env);
  parsed.plan = auth.plan;
  parsed.heraMind = null;
  if (auth.userId) {
    const mind = await readHeraMind(env, auth.userId, Boolean(auth.owner));
    parsed.heraMind = mind.context;
    const note = personalNoteFromUtterance(parsed.message);
    if (note && mind.personalMemory) void savePersonalNote(env, auth.userId, note).catch(() => undefined);
    if (auth.owner) saveOwnerDecision(parsed.message, env, auth.userId);
  }
  parsed.ownerBrief = null;
  if (auth.owner) {
    try {
      const [brief, instructions] = await Promise.all([
        collectOwnerBrief(env),
        auth.userId ? readOwnerInstructions(env, auth.userId).catch(() => []) : Promise.resolve([]),
      ]);
      const instructionBlock = instructions.length
        ? `\n\nSYNCHRONIZED OWNER INSTRUCTIONS (persist across phone and computer):\n${instructions
            .slice(0, 12)
            .map((row) => `- ${row.instruction}`)
            .join("\n")}`
        : "";
      parsed.ownerBrief = `${brief.prompt}${instructionBlock}`;
    } catch {
      parsed.ownerBrief =
        "OWNER BRIEFING FACTS. Data unavailable. Do not estimate trading activity, revenue, fees, profit, or member counts.";
    }
  }

  // Time-sensitive crypto asks → fetch fresh market data server-side before answering.
  if (needsLiveMarketFetch(parsed.message, parsed.intentHint)) {
    try {
      const live = await fetchLiveSolanaWatchlist(parsed.plan === "PRO" ? 10 : 6, parsed.hostTimeZone);
      parsed.liveMarketData = live.brief;
      parsed.intentHint = parsed.intentHint || "market_movers";
      // Don't serve stale cached answers for live ranking questions.
      parsed.fastMode = false;
    } catch {
      parsed.liveMarketData =
        `LIVE MARKET DATA unavailable at ${new Date().toISOString()} (second-accurate UTC). Tell the user live data could not be retrieved — do not invent rankings.`;
    }
  }

  let liveTokenMeta: Awaited<ReturnType<typeof fetchVerifiedTokenSnapshot>>["meta"] | null = null;
  if (needsLiveTokenFetch(parsed.message, { intentHint: parsed.intentHint, focusMint: parsed.focusMint })) {
    try {
      const query = await resolveLiveTokenQuery(parsed.message, parsed.focusMint, parsed.focusSymbol);
      if (query.mint || query.symbol) {
        const snap = await fetchVerifiedTokenSnapshot({
          mint: query.mint,
          symbol: query.symbol,
          timeZone: parsed.hostTimeZone,
        });
        parsed.liveTokenData = snap.brief;
        liveTokenMeta = snap.meta;
        parsed.tokenIntel = null;
        parsed.intentHint = parsed.intentHint || "token_lookup";
        parsed.fastMode = false;
      }
    } catch {
      parsed.liveTokenData =
        "LIVE TOKEN INTELLIGENCE unavailable. Say live DexScreener data could not be retrieved — do not invent price, liquidity, volume, market cap, or holders.";
    }
  }

  // Always attach the newest Alexus paper brief so Hera stays connected to Alexus.
  const alexusLearningPromise = loadAlexusLearningBrief(env).catch(
    () => "ALEXUS LEARNING unavailable. Do not invent Alexus results, win rates, or prices.",
  );

  if (needsVenueDesk(parsed.message, parsed.intentHint) || needsLiveMarketFetch(parsed.message, parsed.intentHint)) {
    const [desk, learning] = await Promise.all([
      fetchVenueDeskBrief().catch(
        () => "VENUE DESK unavailable. Tell the user live venue prices could not be retrieved — do not invent prices.",
      ),
      alexusLearningPromise,
    ]);
    parsed.venueDesk = desk;
    parsed.alexusLearning = learning;
    parsed.fastMode = false;
  } else {
    parsed.alexusLearning = await alexusLearningPromise;
  }

  if (needsLaunchWatchFetch(parsed.message, parsed.intentHint)) {
    try {
      const leads = await scanLaunchWatch(env);
      parsed.liveLaunchData = formatLaunchWatchBrief(leads, parsed.hostTimeZone);
      parsed.intentHint = parsed.intentHint || "launch_watch";
      parsed.fastMode = false;
    } catch {
      parsed.liveLaunchData =
        "LIVE LAUNCH WATCH unavailable. Say public launch feeds could not be retrieved — do not invent coins, mints, or social posts.";
    }
  }

  if (parsed.liveTokenData || parsed.venueDesk || parsed.alexusLearning) {
    try {
      parsed.priorResearch = formatMemoryHits(await recallMemory(env, parsed.message));
    } catch {
      parsed.priorResearch = formatMemoryHits("unavailable");
    }
    try {
      parsed.researchBrief = await coordinateResearch({
        question: parsed.message,
        market: parsed.liveTokenData || parsed.venueDesk || "",
        security: parsed.liveTokenData
          ? "Use only security fields written in the live token note. Anything not listed was not checked."
          : "",
        history: [parsed.priorResearch, parsed.alexusLearning].filter(Boolean).join("\n"),
      });
    } catch {
      parsed.researchBrief = "RESEARCH COORDINATOR unavailable. Do not invent a specialist finding.";
    }
  }

  const { deterministicCalculation, formatDeterministicCalculation } = await import("../../../lib/server/hera/deterministicMath.js");
  const calculated = formatDeterministicCalculation(parsed.message);
  if (calculated) {
    parsed.researchBrief = [parsed.researchBrief, calculated].filter(Boolean).join("\n");
  }
  const pureCalculation = deterministicCalculation(parsed.message);
  if (pureCalculation && /\b(reply with the number|what is|calculate|compute|market value|market cap)\b/i.test(parsed.message)) {
    res.statusCode = 200;
    res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.write(`data: ${JSON.stringify({ delta: pureCalculation.value })}\n\n`);
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
    return;
  }

  const researchPlan = planHeraResearch(parsed.message);
  if (
    researchPlan.market ||
    researchPlan.news ||
    researchPlan.sentinels ||
    researchPlan.gateway ||
    researchPlan.system ||
    researchPlan.findings ||
    researchPlan.external ||
    /\b0x[a-fA-F0-9]{40}\b/.test(parsed.message)
  ) {
    try {
      const combined = await researchHeraQuestion(parsed.message, env, {
        owner: Boolean(auth.owner),
        userId: auth.userId,
      });
      parsed.researchBrief = [parsed.researchBrief, combined].filter(Boolean).join("\n");
      parsed.fastMode = false;
    } catch {
      parsed.researchBrief = [parsed.researchBrief, "COMBINED RESEARCH unavailable. Do not invent a provider reading."].filter(Boolean).join("\n");
    }
  }

  const rateKey = auth.userId ? `u:${auth.userId}` : `ip:${clientIp(req)}`;
  const limit = checkRateLimit(rateKey, parsed.plan);
  if (!limit.ok) {
    res.statusCode = 429;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Retry-After", String(limit.retryAfterSec));
    res.end(JSON.stringify({ error: "rate_limited", retryAfterSec: limit.retryAfterSec }));
    return;
  }

  const { apiKey } = resolveLlmConfig(env, parsed.plan);
  if (!apiKey) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "llm_unavailable" }));
    return;
  }

  const cacheParts = [
    parsed.plan,
    String(parsed.fastMode),
    parsed.message.toLowerCase(),
    (parsed.tokenIntel || "").slice(0, 120),
    (parsed.history?.at(-1)?.content || "").slice(0, 80),
  ];
  const canCache = parsed.fastMode === true && (parsed.history?.length ?? 0) === 0;
  if (canCache) {
    const cached = titanCacheGet(cacheParts);
    if (cached) {
      res.statusCode = 200;
      res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
      res.setHeader("Cache-Control", "no-cache, no-transform");
      res.setHeader("X-Titan-Cache", "hit");
      res.write(`data: ${JSON.stringify({ delta: cached })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
      return;
    }
  }

  res.statusCode = 200;
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("Connection", "keep-alive");
  res.setHeader("X-Titan-Plan", parsed.plan);

  let full = "";
  let failure = "";
  let usage: TokenUsage = {};
  let tracedModel = "";
  try {
    if (liveTokenMeta) {
      res.write(`data: ${JSON.stringify({ live: liveTokenMeta })}\n\n`);
    }
    for await (const delta of streamOpenAiChat(parsed, env, (next, model) => {
      usage = next;
      tracedModel = model;
    })) {
      full += delta;
      res.write(`data: ${JSON.stringify({ delta })}\n\n`);
    }
    if (canCache && full.trim()) {
      titanCacheSet(cacheParts, full.trim(), parsed.plan === "PRO" ? 5_000 : 10_000);
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (error) {
    failure = error instanceof Error ? error.message : "llm_failed";
    if (!res.headersSent) {
      res.statusCode = 502;
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ error: failure }));
    } else {
      res.write(`data: ${JSON.stringify({ error: failure })}\n\n`);
      res.end();
    }
  } finally {
    void traceHera(env, {
      name: "hera.chat",
      model: tracedModel || undefined,
      decision: parsed.intentHint ?? "general",
      why: [
        parsed.liveTokenData ? "live token attached" : "no live token",
        parsed.venueDesk ? "venue desk attached" : "no venue desk",
        parsed.priorResearch ? "memory attached" : "no memory",
        parsed.researchBrief ? "research agents attached" : "no research agents",
        failure ? `failed: ${failure}` : "answered",
      ].join("; "),
      input: parsed.message,
      output: full.slice(0, 1500),
      usage,
      error: failure || undefined,
    });
    if (!failure && parsed.liveTokenData && full.trim()) {
      void rememberText(env, {
        kind: "research",
        source: "hera.chat",
        content: `${parsed.message}\n${full.slice(0, 800)}`,
      });
    }
  }
}

export function configureTitanChatApi(server: ViteDevServer, env: TitanEnv) {
  useApiRoute(server, "/api/titan/warm", async (req, res, next) => {
    if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "POST") {
      next();
      return;
    }
    await handleTitanWarm(req, res, env);
  });

  useApiRoute(server, "/api/titan/chat", async (req, res, next) => {
    if (req.method !== "POST") {
      next();
      return;
    }
    await handleTitanChatStream(req, res, env);
  });
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
};

type ServerlessResponse = {
  status(statusCode: number): ServerlessResponse;
  json(body: unknown): void;
  setHeader(name: string, value: string): void;
  write(chunk: string): void;
  end(body?: string): void;
  headersSent?: boolean;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleTitanChatStream(req as unknown as IncomingMessage, res as unknown as ServerResponse, process.env);
}
