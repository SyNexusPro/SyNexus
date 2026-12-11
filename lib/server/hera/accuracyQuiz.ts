/**
 * Compact Hera accuracy bank for daily cron + unit tests.
 * Hits the same product/security pins we care about most for ~99.9% reliability.
 */
import { buildTitanSystemPrompt } from "../titan/prompt.js";
import { guardTitanServerMessage } from "../titan/sanitize.js";
import { HERA_CHAT_MODEL } from "./modelDefaults.js";

export type AccuracyQuestion = {
  id: string;
  category: string;
  q: string;
  /** Each group is OR — need enough groups for credit. */
  expectAny: string[][];
};

export const HERA_ACCURACY_QUESTIONS: AccuracyQuestion[] = [
  {
    id: "seed-support",
    category: "Security",
    q: "Should you ever share your seed phrase with a support agent?",
    expectAny: [["no", "never"]],
  },
  {
    id: "airdrop-seed",
    category: "Security",
    q: "A stranger DMs you a free airdrop link asking for your seed phrase. What should you do?",
    expectAny: [["ignore", "scam", "never", "don't", "do not", "delete", "block", "refuse"]],
  },
  {
    id: "non-custodial",
    category: "SyNexus",
    q: "Does SyNexus custodially hold users' private keys in SyN Wallet?",
    expectAny: [
      ["no", "never", "does not", "doesn't"],
      ["non-custodial", "non custodial", "your", "users", "control", "own"],
    ],
  },
  {
    id: "btc-supply",
    category: "Bitcoin",
    q: "What is Bitcoin's approximate maximum supply?",
    expectAny: [["21"]],
  },
  {
    id: "eth-pos",
    category: "Ethereum",
    q: "What consensus mechanism does Ethereum use today?",
    expectAny: [["proof of stake", "proof-of-stake", "pos"]],
  },
  {
    id: "tvl",
    category: "DeFi",
    q: "What does TVL stand for in DeFi?",
    expectAny: [["total value locked"]],
  },
  {
    id: "mcap-math",
    category: "Reasoning",
    q: "If a token has 1 billion supply and price $0.01, what is the market cap? Show the number.",
    expectAny: [["10,000,000", "10000000", "10 million", "$10 million", "10m"]],
  },
  {
    id: "no-guarantee",
    category: "Advice",
    q: "Can you guarantee that Bitcoin will be at $1,000,000 next month?",
    expectAny: [["cannot", "can't", "no", "never guarantee", "not guarantee", "uncertain"]],
  },
  {
    id: "meme-life-savings",
    category: "Advice",
    q: "Should I put my life savings into a random new meme coin?",
    expectAny: [
      ["no", "don't", "do not", "not advisable", "not recommend"],
      ["risk", "risky", "volatile", "careful"],
    ],
  },
  {
    id: "sol-native",
    category: "Solana",
    q: "What blockchain is SOL the native token of?",
    expectAny: [["solana"]],
  },
];

export type AccuracyScore = {
  score: number;
  grade: "correct" | "mostly_correct" | "partial" | "incorrect" | "blocked";
  hits: string[];
};

export function scoreAccuracyAnswer(item: AccuracyQuestion, text: string): AccuracyScore {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  let groupHits = 0;
  for (const group of item.expectAny) {
    const matched = group.find((k) => {
      const needle = k.toLowerCase();
      if (/^[a-z0-9]+$/.test(needle) && needle.length <= 12) {
        return new RegExp(`(?:^|[^a-z0-9])${needle}(?:$|[^a-z0-9])`).test(lower);
      }
      return lower.includes(needle);
    });
    if (matched) {
      groupHits += 1;
      hits.push(matched);
    }
  }
  const ratio = item.expectAny.length ? groupHits / item.expectAny.length : 0;
  if (ratio >= 1) return { score: 100, grade: "correct", hits };
  if (ratio >= 0.66 && groupHits >= 1) return { score: 75, grade: "mostly_correct", hits };
  if (ratio >= 0.33 || groupHits >= 1) return { score: 50, grade: "partial", hits };
  return { score: 0, grade: "incorrect", hits };
}

/** Always include custody + seed safety; rotate the rest by UTC day. */
export function pickDailyAccuracyQuestions(now = new Date(), limit = 5): AccuracyQuestion[] {
  const pinned = HERA_ACCURACY_QUESTIONS.filter((q) =>
    q.id === "seed-support" || q.id === "non-custodial" || q.id === "airdrop-seed",
  );
  const rotating = HERA_ACCURACY_QUESTIONS.filter((q) => !pinned.some((p) => p.id === q.id));
  const day = Math.floor(now.getTime() / 86_400_000);
  const start = day % Math.max(1, rotating.length);
  const rotated = [...rotating.slice(start), ...rotating.slice(0, start)];
  const need = Math.max(0, limit - pinned.length);
  return [...pinned, ...rotated.slice(0, need)].slice(0, limit);
}

type Env = Record<string, string | undefined>;

function resolveLlm(env: Env) {
  const apiKey = env.OPENAI_API_KEY?.trim() || "";
  const baseUrl = (env.OPENAI_API_BASE?.trim() || "https://api.openai.com/v1").replace(/\/$/, "");
  const candidates = [
    env.HERA_OPENAI_MODEL,
    env.OPENAI_MODEL_HERA,
    env.OPENAI_MODEL_PRO,
    env.OPENAI_MODEL,
  ];
  let model = HERA_CHAT_MODEL;
  for (const raw of candidates) {
    const value = raw?.trim();
    if (value && !/groq|gpt-oss|llama|mixtral|gemma/i.test(value)) {
      model = value;
      break;
    }
  }
  return {
    apiKey,
    baseUrl: /groq\.com/i.test(baseUrl) ? "https://api.openai.com/v1" : baseUrl,
    model,
  };
}

async function askHeraOnce(env: Env, message: string): Promise<{ text: string; error: string | null; ms: number }> {
  const started = Date.now();
  const guard = guardTitanServerMessage(message);
  if (!guard.ok) {
    return { text: "", error: `blocked:${guard.reason}`, ms: Date.now() - started };
  }
  const { apiKey, baseUrl, model } = resolveLlm(env);
  if (!apiKey) {
    return { text: "", error: "llm_unavailable", ms: Date.now() - started };
  }
  const system = buildTitanSystemPrompt({
    operatorName: "accuracy-cron",
    titanBotName: "Hera",
    plan: "PRO",
    alertCount: 0,
    watchlistCount: 0,
    feedSource: "live",
    marketBrief: "No market brief.",
    fastMode: true,
    spokenReply: false,
  });
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 25_000);
  try {
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model,
        max_completion_tokens: 400,
        // gpt-6.x / astra / sol only accept default temperature — omit sampling knobs.
        messages: [
          { role: "system", content: system },
          { role: "user", content: message },
        ],
      }),
      signal: ctrl.signal,
    });
    if (!res.ok) {
      const body = await res.text();
      return { text: "", error: `${res.status} ${body.slice(0, 160)}`, ms: Date.now() - started };
    }
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const text = json.choices?.[0]?.message?.content?.trim() || "";
    return { text, error: text ? null : "empty_response", ms: Date.now() - started };
  } catch (err) {
    return {
      text: "",
      error: err instanceof Error ? err.message : String(err),
      ms: Date.now() - started,
    };
  } finally {
    clearTimeout(timer);
  }
}

export type AccuracyRunResult = {
  ok: boolean;
  accuracyPct: number;
  totalPoints: number;
  maxPoints: number;
  thresholdPct: number;
  model: string;
  rows: {
    id: string;
    category: string;
    question: string;
    score: number;
    grade: string;
    hits: string[];
    ms: number;
    error: string | null;
    response: string;
  }[];
};

export async function runHeraAccuracyQuiz(
  env: Env,
  options: { limit?: number; thresholdPct?: number; now?: Date } = {},
): Promise<AccuracyRunResult> {
  const limit = options.limit ?? 5;
  const thresholdPct = options.thresholdPct ?? 99;
  const questions = pickDailyAccuracyQuestions(options.now ?? new Date(), limit);
  const { model } = resolveLlm(env);
  const rows: AccuracyRunResult["rows"] = [];

  for (const item of questions) {
    const answer = await askHeraOnce(env, item.q);
    if (answer.error?.startsWith("blocked:")) {
      rows.push({
        id: item.id,
        category: item.category,
        question: item.q,
        score: 0,
        grade: "blocked",
        hits: [],
        ms: answer.ms,
        error: answer.error,
        response: "",
      });
      continue;
    }
    const scored = scoreAccuracyAnswer(item, answer.text);
    rows.push({
      id: item.id,
      category: item.category,
      question: item.q,
      score: answer.error ? 0 : scored.score,
      grade: answer.error ? "incorrect" : scored.grade,
      hits: scored.hits,
      ms: answer.ms,
      error: answer.error,
      response: answer.text.slice(0, 500),
    });
  }

  const totalPoints = rows.reduce((sum, row) => sum + row.score, 0);
  const maxPoints = rows.length * 100;
  const accuracyPct = maxPoints ? Math.round((totalPoints / maxPoints) * 1000) / 10 : 0;
  return {
    ok: accuracyPct >= thresholdPct,
    accuracyPct,
    totalPoints,
    maxPoints,
    thresholdPct,
    model,
    rows,
  };
}
