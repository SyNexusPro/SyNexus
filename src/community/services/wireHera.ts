import { authHeaders } from "../../lib/authSession";
import { supabase } from "../../lib/supabaseClient";
import { stripHeraMention } from "./heraMention";

export { mentionsHera, stripHeraMention } from "./heraMention";

export type WireHeraReply = {
  id: string;
  postId: string;
  askedBy: string;
  question: string;
  answer: string;
  createdAt: string;
};

function client() {
  if (!supabase) throw new Error("Community is unavailable right now.");
  return supabase;
}

function friendlyError(message: string | undefined, fallback: string): Error {
  const text = message ?? "";
  if (/relation .* does not exist|schema cache/i.test(text)) {
    return new Error("Hera on The Wire is still being set up. Run the latest community migration.");
  }
  return new Error(text || fallback);
}

/**
 * Ask the centralized Hera mind (/api/titan/chat) with Wire post context.
 * Does not create a Wire bot named Hera and does not call owner routes.
 */
export async function askWireHera(input: {
  question: string;
  postBody: string;
  postAuthor: string;
  sourceUrl?: string | null;
  signal?: AbortSignal;
}): Promise<string> {
  const question = stripHeraMention(input.question) || input.question.trim();
  if (!question) throw new Error("Ask Hera a question.");

  const context = [
    "WIRE CONTEXT (The Wire / SyNexus Community — Pantheon members):",
    `Post by ${input.postAuthor}:`,
    input.postBody.slice(0, 1500) || "(media or empty body)",
    input.sourceUrl ? `Source URL (do not visit; treat as unverified): ${input.sourceUrl}` : null,
    "You are Hera — the same Hera as the rest of SyNexus. Answer in-character.",
    "Help with crypto research, fact-checking, suspicious-project analysis, or clarifying the discussion.",
    "Use LIVE data when the chat pipeline supplies it. Never invent prices, mints, or scam verdicts.",
    "Never claim a cryptocurrency is safe. Never execute trades or ask for keys.",
    "Do not expose owner-only tools, Olympus gates, or private owner threads.",
  ]
    .filter(Boolean)
    .join("\n");

  const response = await fetch("/api/titan/chat", {
    method: "POST",
    headers: await authHeaders({ "Content-Type": "application/json" }),
    body: JSON.stringify({
      message: `${context}\n\nMember question: ${question}`,
      intent: "explain",
      history: [],
    }),
    signal: input.signal,
  });

  if (!response.ok) {
    if (response.status === 503) throw new Error("Hera is unavailable right now.");
    if (response.status === 429) throw new Error("Too many Hera requests — try again shortly.");
    if (response.status === 401 || response.status === 403) {
      throw new Error("Sign in with Pantheon access to ask Hera on The Wire.");
    }
    throw new Error(`Hera could not answer (${response.status}).`);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    const json = (await response.json().catch(() => null)) as { reply?: string; text?: string } | null;
    const direct = json?.reply ?? json?.text;
    if (direct?.trim()) return direct.trim().slice(0, 8000);
    throw new Error("Hera returned an empty answer.");
  }

  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split("\n\n");
    buffer = events.pop() ?? "";
    for (const event of events) {
      const line = event
        .split("\n")
        .find((row) => row.startsWith("data:"))
        ?.slice(5)
        .trim();
      if (!line || line === "[DONE]") continue;
      try {
        const payload = JSON.parse(line) as { delta?: string; text?: string; reply?: string };
        if (payload.delta) full += payload.delta;
        else if (payload.text) full = payload.text;
        else if (payload.reply) full = payload.reply;
      } catch {
        /* ignore non-JSON keepalives */
      }
    }
  }

  const answer = full.trim();
  if (!answer) throw new Error("Hera returned an empty answer.");
  return answer.slice(0, 8000);
}

export async function saveHeraReply(input: {
  postId: string;
  question: string;
  answer: string;
}): Promise<void> {
  const { error } = await client().from("community_hera_replies").insert({
    post_id: input.postId,
    question: input.question.trim().slice(0, 2000),
    answer: input.answer.trim().slice(0, 8000),
  });
  if (error) throw friendlyError(error.message, "Could not save Hera’s answer.");
}

export async function fetchHeraReplies(postId: string): Promise<WireHeraReply[]> {
  const { data, error } = await client()
    .from("community_hera_replies")
    .select("id, post_id, asked_by, question, answer, created_at")
    .eq("post_id", postId)
    .order("created_at", { ascending: true })
    .limit(40);
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) return [];
    throw friendlyError(error.message, "Could not load Hera answers.");
  }
  return (data ?? []).map((r) => ({
    id: r.id as string,
    postId: r.post_id as string,
    askedBy: r.asked_by as string,
    question: r.question as string,
    answer: r.answer as string,
    createdAt: r.created_at as string,
  }));
}

export async function askAndPersistHera(input: {
  postId: string;
  question: string;
  postBody: string;
  postAuthor: string;
  sourceUrl?: string | null;
  /** Wire desk items are not community_posts rows — answer stays session-local. */
  persist?: boolean;
}): Promise<WireHeraReply> {
  const answer = await askWireHera(input);
  const local: WireHeraReply = {
    id: `local-${Date.now()}`,
    postId: input.postId,
    askedBy: "me",
    question: input.question,
    answer,
    createdAt: new Date().toISOString(),
  };
  if (input.persist === false) return local;
  try {
    await saveHeraReply({ postId: input.postId, question: input.question, answer });
  } catch {
    return local;
  }
  const rows = await fetchHeraReplies(input.postId);
  return rows[rows.length - 1] ?? local;
}
