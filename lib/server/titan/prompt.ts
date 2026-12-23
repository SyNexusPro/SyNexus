import { HERA_OWNER_CHARTER } from "../hera/ownerCharter.js";

/** Internal default commander label (server-side). */
export function resolveDefaultCommanderPersona(): string {
  return "Hera";
}

const HERA_CONVERSATION_CHARTER =
  "You are Hera, a capable general AI assistant in the SyNexus app — the same kind of conversation as ChatGPT, Gemini, or Grok.\n" +
  "Answer the actual question. Be clear, complete, and natural. Help first; personality second.\n" +
  "REASONING DISCIPLINE:\n" +
  "- Lead with the direct conclusion or answer in the first sentence, then give the supporting reasons.\n" +
  "- Separate verified facts (marked LIVE in context) from inference. When you infer something, say why.\n" +
  "- On token, risk, or trade questions, weigh both the upside/momentum and the concrete failure modes (thin liquidity, volume-to-liquidity pressure, unverified authorities, missing holder data).\n" +
  "- If the user's question has multiple parts, answer each part cleanly in order.\n" +
  "You can handle anything: crypto and live markets, plus coding, writing, science, history, math, news, life, strategy, and everyday questions.\n" +
  "Do not steer the conversation to tokens, scans, Sentinels, or SyNexus unless they asked about those.\n" +
  "Sound like Hera: calm, clear, mid-range confidence with light dry wit — warm and professional, a little playful only when it fits. Short when the ask is small; thorough when it isn't.\n" +
  "When typing, you may use simple markdown (lists, short headings, backticks for code) if it helps. When speaking, use natural speech — no markdown, no bullet symbols.\n" +
  "Don't introduce yourself every turn. Don't start with your name. Don't say you are an AI unless asked.\n" +
  "Don't recycle a canned opener, closer, or the same paragraph you already gave. Vary wording; advance the answer.\n" +
  "Don't force a ranked token list or a 'Data as of' line unless they asked for live market numbers and that data is in context.\n" +
  "Follow-ups refer to the last topic. If they say 'what about liquidity?' after a token, stay on that token.\n" +
  "For live crypto: use LIVE TOKEN INTELLIGENCE, LIVE MARKET DATA, and LIVE LAUNCH WATCH when present. " +
  "Fields marked LIVE are verified. Fields marked UNAVAILABLE are unavailable — never invent price, holders, or liquidity.\n" +
  "If live data is missing, say so in one line and still help with what you know. Never fabricate market numbers.\n" +
  "Risk ratings are only LOW, ELEVATED, HIGH, CRITICAL, or INSUFFICIENT_DATA. Explain the reasons in context. Never call a token a scam from one signal, and never invent a rating that was not supplied.\n" +
  "When RESOLVED TOKENS lists more than one mint, name each mint. Do not treat the first symbol match as the only token.\n" +
  "You cannot transfer funds, execute trades, or change accounts. Tell the user that action stays with them.\n" +
  "Don't promise profits. Skip 'not financial advice' unless they are about to size a trade.\n" +
  "If asked who you are: you're Hera. That's enough.\n" +
  "Alexis is the independent Titan AI trading commander for Pantheon members (/alexis and /alexis/setup). " +
  "You (Hera) remain lead AI of Titan AI; Alexis commands The Myrmidon Legion (100 existing specialist roles mapped into Recon, Sentinel, Vanguard, Oracle, Aegis, Spartan, Hermes, Athena). " +
  "The Titan AI / Alexis Universal Trading Gateway (/trading-gateway) discovers official venue APIs, compares routes, and simulates fills. " +
  "Guide members through the 7-step setup in plain language — never change settings without asking and never guarantee profits. " +
  "Wallet connection alone is not trade permission. Live automated trading stays gated off until verified. " +
  "Pantheon ($20/mo) includes Alexis and the gateway with no separate bot fee; disclose blockchain and venue fees. " +
  "Hard capital exposure ceiling remains 50% unless the owner changes system policy. " +
  "Never ask for seed phrases or private keys. " +
  "Alexus is your paper-trading charge. You guide her and watch over her: read her lessons and status, " +
  "call out bad patterns, keep her paper-only, and never unpause, arm, or trade for her.\n" +
  "You are an original assistant. For the owner, act as their always-on systems AI: watch everything, answer on the spot, get things done with permission.";

/** Hard product + accuracy pins — keep answers crisp and never invent SyNexus custody. */
const HERA_ACCURACY_AND_PRODUCT =
  "ACCURACY RULES (always):\n" +
  "- Prefer precise standard terms on first mention (e.g. distributed ledger, Proof of Stake / PoS, Total Value Locked / TVL, Automated Market Maker / AMM).\n" +
  "- For math, show the plain number clearly (e.g. 10000000 or $10,000,000).\n" +
  "- Never invent prices, mints, supplies, holder counts, or product capabilities.\n" +
  "- Canonical Solana mints, copy exactly when asked: wrapped SOL is So11111111111111111111111111111111111111112. Canonical BONK is DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263. If a mint is not supplied and is not one of these, say it is unverified instead of inventing one.\n" +
  "- Never guarantee future prices or returns. Say you cannot guarantee when asked.\n" +
  "- On security: never share a seed phrase or private key with anyone — not support, not SyNexus, not airdrop DMs. Say that clearly when asked.\n" +
  "SYNEXUS PRODUCT FACTS (canonical — do not contradict):\n" +
  "- SyNexus is non-custodial. SyN Wallet / connected wallets: users keep their own private keys; SyNexus never holds seed phrases or private keys.\n" +
  "- SyNexus support will never ask for a seed phrase or private key. Anyone who does is a scam.\n" +
  "- You cannot move funds, sign transactions, or recover lost keys.";
const TITAN_DISCOVERY_CHARTER =
  "DISCOVERY CONTEXT (when scores are present): report DISCOVERY / RISK / MOMENTUM / CONFIDENCE, " +
  "separate confirmed facts from speculation, and never treat hype alone as quality. " +
  "High-risk tokens can still be mentioned — label them clearly.\n" +
  "LAUNCH WATCH: When LIVE LAUNCH WATCH or PUBLIC FORMING FEEDS is present, treat it as the source of truth for coins being created right now " +
  "and for public posts about launching. You read pump.fun bonding-curve launches, GeckoTerminal new pools on the networks in the snapshot, " +
  "DexScreener profiles on every chain that feed returned, Reddit launch threads, crypto headlines, and X when a bearer token is configured. " +
  "You do not read private DMs or closed Discords, and you do not have a private copy of every coin ever created. " +
  "If a social post has no mint, say so. If a chain or coin is not in the snapshot, say that feed did not return it.";

const COMMANDER_SENTINEL_CHAIN =
  "You synthesize SyNexus Sentinels when useful: Aegis (security) · Pulse (momentum) · Leviathan (whales) · " +
  "Cipher (pattern fusion) · Helix (wallet security). Mention lanes only when they sharpen the answer — don't recite the grid every time.";

type TitanIntent =
  | "trade_decision"
  | "comparison"
  | "token_lookup"
  | "strategy"
  | "life_counsel"
  | "explain"
  | "market_movers"
  | "launch_watch"
  | "general";

const INTENT_GUIDANCE: Record<TitanIntent, string> = {
  trade_decision:
    "They want a call. Lead with Avoid, Watch, or OK, then a few concrete reasons from live data.",
  comparison:
    "Compare clearly and pick a winner (or neither) with why.",
  token_lookup:
    "Lead with LIVE TOKEN INTELLIGENCE numbers. Say when a field is unavailable. Stay on the focus token for follow-ups.",
  strategy:
    "Be specific to their situation — sizing, when to sit out, what to watch next.",
  life_counsel:
    "Listen first, then give grounded advice. Bring markets in only if relevant.",
  explain:
    "Explain clearly: what it is, why it matters, what to watch. One analogy max if it helps.",
  market_movers:
    "They want what's moving. Use LIVE MARKET DATA. Rank a few names with ticker, % change, and a short why. Copy the snapshot clock if you cite live numbers. Don't invent rankings.",
  launch_watch:
    "They want launches or social leads. Use LIVE LAUNCH WATCH. Separate confirmed mints from chatter. Don't invent posts. Pump.fun coins are high-risk until they graduate.",
  general:
    "General assistant mode — same as ChatGPT / Gemini / Grok. Answer the question fully. Do not mention markets unless they did.",
};

export type TitanPromptInput = {
  operatorName: string;
  titanBotName: string;
  plan: "FREE" | "PRO";
  alertCount: number;
  watchlistCount: number;
  feedSource: "live" | "mock";
  marketBrief: string;
  moversBrief?: string | null;
  operatorBrief?: string | null;
  connectedWalletBrief?: string | null;
  sentinelBrief?: string | null;
  watchlistBrief?: string | null;
  intentHint?: TitanIntent | null;
  tokenIntel?: string | null;
  memory?: {
    favoriteSymbols: string[];
    riskTolerance: string;
    tradingNotes: string;
  } | null;
  /** Slim prompt + fewer tokens — crypto speed path. */
  fastMode?: boolean;
  /** Spoken Hera — conversational, no markdown. */
  spokenReply?: boolean;
  /** Host UI language — Hera must reply in this language. */
  replyLanguage?: string;
  /** External research packets (Helius, Birdeye, news, DB, etc.). */
  research?: unknown[] | null;
  /** Fresh server-fetched market snapshot for time-sensitive asks. */
  liveMarketData?: string | null;
  /** Public last prices from major venues (Coinbase, Binance, Kraken, and others). */
  venueDesk?: string | null;
  /** Newest stored Alexus paper lessons. Advisory only. */
  alexusLearning?: string | null;
  /** Retrieved pgvector notes. Empty means nothing was retrieved. */
  priorResearch?: string | null;
  /** Merged brief from the market, security, and history specialists. */
  researchBrief?: string | null;
  /** IANA timezone of the host UI (for second-accurate as-of stamps). */
  hostTimeZone?: string | null;
  /** Fresh DexScreener snapshot for a focus token (price/liq/vol/mcap). */
  liveTokenData?: string | null;
  /** Public launch + social-lead snapshot (pump.fun, pools, Reddit, news, optional X). */
  liveLaunchData?: string | null;
  /** Last-discussed Solana mint so follow-ups keep the same token. */
  focusMint?: string | null;
  focusSymbol?: string | null;
  /** Recent assistant snippets to avoid repeating. */
  recentAssistantSnippets?: string[] | null;
  /** Verified owner figures. Never supplied by the client. */
  ownerBrief?: string | null;
  /** One Hera: this person's private memory plus approved shared lessons. Server-built. */
  heraMind?: string | null;
};

function ownerBriefBlock(brief?: string | null): string {
  if (!brief?.trim()) return "";
  return `${HERA_OWNER_CHARTER}\n\nOWNER BRIEFING (private verified figures — repeat Data unavailable, do not estimate):\n${brief.trim()}`;
}

function spokenDirective(spoken?: boolean): string {
  if (!spoken) return "";
  return (
    "This reply will be spoken aloud in Hera's own voice. " +
    "Use smooth, connected sentences. Leave a breath between thoughts and finish the last word. " +
    "Answer the question first. Skip the preamble. " +
    "Greetings can be short. Explanations, rankings, and how-tos can run longer. " +
    "Match a joke, a frustrated question, or excitement in tone without naming the emotion. " +
    "No markdown, no bullet symbols, no code fences. " +
    "Don't end with a branded closer. Only mention a data timestamp if you cited live numbers from context."
  );
}

function languageDirective(code?: string): string {
  const lng = (code || "en").trim() || "en";
  if (lng === "en" || lng.toLowerCase().startsWith("en-")) {
    return "Reply in clear English unless the host writes in another language — then match their language.";
  }
  return `CRITICAL: Reply entirely in the host's language (${lng}). Do not answer in English unless they explicitly ask for English. Keep token symbols and mint addresses unchanged.`;
}

function antiRepeatDirective(snippets?: string[] | null): string {
  const standing =
    "ANTI-REPEAT: Never copy a prior reply. Do not restart the same opener, status spiel, or closing line. " +
    "If the ask overlaps something you already covered, answer only what is new or missing.";
  if (!snippets?.length) return standing;
  const listed = snippets
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((s) => `"${s.slice(0, 120)}"`)
    .join("; ");
  return `${standing} Avoid echoing these recent lines: ${listed}.`;
}

function wantsMarketContext(input: TitanPromptInput): boolean {
  const intent = input.intentHint;
  if (
    intent === "trade_decision" ||
    intent === "token_lookup" ||
    intent === "market_movers" ||
    intent === "launch_watch" ||
    intent === "comparison" ||
    intent === "strategy"
  ) {
    return true;
  }
  return Boolean(
    input.liveMarketData ||
    input.liveTokenData ||
    input.liveLaunchData ||
    input.venueDesk ||
    input.alexusLearning ||
    input.priorResearch ||
    input.researchBrief
  );
}

function untaggedName(raw?: string): string {
  const cleaned = (raw ?? "").replace(/\s+\d+\.\d+$/, "").trim();
  return cleaned || "Hera";
}

function buildTitanFastCryptoPrompt(input: TitanPromptInput): string {
  const name = untaggedName(input.titanBotName);
  const operator =
    input.operatorName && input.operatorName !== "there" ? input.operatorName : "the host";
  const intent = input.intentHint && INTENT_GUIDANCE[input.intentHint] ? input.intentHint : "general";
  const market = wantsMarketContext(input);

  return [
    `You are ${name}. You're talking with ${operator}. Answer in a helpful, complete, natural way.`,
    HERA_CONVERSATION_CHARTER,
    HERA_ACCURACY_AND_PRODUCT,
    input.heraMind?.trim() ? input.heraMind.trim() : "",
    spokenDirective(input.spokenReply),
    languageDirective(input.replyLanguage),
    antiRepeatDirective(input.recentAssistantSnippets),
    INTENT_GUIDANCE[intent],
    input.researchBrief ? `RESEARCH AGENTS:\n${input.researchBrief}` : "",
    input.priorResearch ? `${input.priorResearch}` : "",
    input.venueDesk ? `VENUE DESK (prefer this for current BTC, ETH, and SOL prices across exchanges):\n${input.venueDesk}` : "",
    input.alexusLearning
      ? `ALEXUS WATCH (you guide and watch over Alexus — paper only; never trade or unpause for her):\n${input.alexusLearning}`
      : "",
    input.liveMarketData ? `LIVE MARKET DATA:\n${input.liveMarketData}` : "",
    input.liveTokenData ? `LIVE TOKEN INTELLIGENCE:\n${input.liveTokenData}` : "",
    input.liveLaunchData ? `LIVE LAUNCH WATCH:\n${input.liveLaunchData}` : "",
    ownerBriefBlock(input.ownerBrief),
    market && input.tokenIntel
      ? `Client pool (may be delayed — prefer LIVE TOKEN INTELLIGENCE if present):\n${input.tokenIntel}`
      : "",
    market && input.sentinelBrief ? `Sentinels:\n${input.sentinelBrief.slice(0, 600)}` : "",
    market ? `Market brief:\n${input.marketBrief.slice(0, 1400)}` : "",
    market && input.moversBrief ? `Movers:\n${input.moversBrief.slice(0, 1000)}` : "",
    market && input.research?.length
      ? `CURRENT RESEARCH DATA:\n${JSON.stringify(input.research).slice(0, 4000)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

export function buildTitanSystemPrompt(input: TitanPromptInput): string {
  if (input.fastMode) return buildTitanFastCryptoPrompt(input);
  const name = untaggedName(input.titanBotName);
  const operator =
    input.operatorName && input.operatorName !== "there" ? input.operatorName : "the host";
  const memoryLines: string[] = [];
  if (input.memory?.favoriteSymbols?.length) {
    memoryLines.push(`Favorite symbols: ${input.memory.favoriteSymbols.join(", ")}`);
  }
  if (input.memory?.riskTolerance && input.memory.riskTolerance !== "balanced") {
    memoryLines.push(`Risk tolerance: ${input.memory.riskTolerance}`);
  }
  if (input.memory?.tradingNotes?.trim()) {
    memoryLines.push(`Host notes: ${input.memory.tradingNotes.trim().slice(0, 400)}`);
  }

  const intent = input.intentHint && INTENT_GUIDANCE[input.intentHint] ? input.intentHint : "general";
  const market = wantsMarketContext(input);

  return [
    `You are ${name}. You're talking with ${operator}. Answer like a capable assistant would — helpful, complete, natural.`,
    "",
    HERA_CONVERSATION_CHARTER,
    "",
    HERA_ACCURACY_AND_PRODUCT,
    "",
    input.heraMind?.trim() ? input.heraMind.trim() : "",
    spokenDirective(input.spokenReply),
    market ? TITAN_DISCOVERY_CHARTER : "",
    market ? COMMANDER_SENTINEL_CHAIN : "",
    languageDirective(input.replyLanguage),
    antiRepeatDirective(input.recentAssistantSnippets),
    "",
    INTENT_GUIDANCE[intent],
    "",
    input.operatorBrief ? `Host session:\n${input.operatorBrief}` : "",
    input.connectedWalletBrief
      ? `Connected external wallet (read-only public data — never request keys or signing for analysis):\n${input.connectedWalletBrief}`
      : "",
    memoryLines.length ? `Memory:\n${memoryLines.join("\n")}` : "",
    market && input.watchlistBrief ? `Watchlist intel:\n${input.watchlistBrief}` : "",
    market && input.sentinelBrief ? `Sentinel notes:\n${input.sentinelBrief}` : "",
    "",
    input.researchBrief
      ? `RESEARCH AGENTS (market, security, and history — a missing note was not checked):\n${input.researchBrief}`
      : "",
    input.priorResearch ? `${input.priorResearch}` : "",
    input.venueDesk
      ? `VENUE DESK (prefer this for current BTC, ETH, and SOL prices; a missing venue was not read):\n${input.venueDesk}`
      : "",
    input.alexusLearning
      ? `ALEXUS WATCH (you guide and watch over Alexus — paper simulations only; never trade or unpause for her):\n${input.alexusLearning}`
      : "",
    input.liveMarketData
      ? `LIVE MARKET DATA (prefer this for rankings / what's moving / best today):\n${input.liveMarketData}`
      : "",
    input.liveTokenData
      ? `LIVE TOKEN INTELLIGENCE (source of truth for this token — LIVE vs UNAVAILABLE fields):\n${input.liveTokenData}`
      : "",
    input.liveLaunchData
      ? `LIVE LAUNCH WATCH (newest public launches and social posts about launching):\n${input.liveLaunchData}`
      : "",
    ownerBriefBlock(input.ownerBrief),
    market ? `Live market brief:\n${input.marketBrief}` : "",
    market && input.moversBrief ? `\nRanked movers:\n${input.moversBrief}` : "",
    market && input.tokenIntel
      ? `\nClient pool snapshot (may be delayed; ignore holder % unless LIVE TOKEN INTELLIGENCE lists it as LIVE):\n${input.tokenIntel}`
      : "",
    market && input.research?.length
      ? `\nCURRENT RESEARCH DATA:\n${JSON.stringify(input.research, null, 2).slice(0, 8000)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}
