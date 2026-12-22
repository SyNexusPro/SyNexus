/**
 * Tools the live voice session may call. Trading, signing, and pause changes are absent on purpose.
 * Keep in sync with lib/server/hera/approvedTools.ts (read-only set).
 */

export type VoiceToolSpec = {
  type: "function";
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, { type: "string"; description: string }>;
    required: string[];
    additionalProperties: false;
  };
};

export const HERA_VOICE_TOOLS: readonly VoiceToolSpec[] = [
  {
    type: "function",
    name: "memory_search",
    description: "Retrieve stored Hera research notes for this question. Use only when prior research would change the answer.",
    parameters: {
      type: "object",
      properties: { query: { type: "string", description: "The question to search, in the person's words." } },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "venue_desk",
    description: "Read public last prices from major venues. No orders.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "alexus_learning",
    description:
      "Check on Alexus — Hera's paper-trading charge. Returns watch status and paper lessons. Not a trade, unpause, or settings change.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "route_compare",
    description: "Compare a Jupiter round-trip quote with the GMGN fee schedule. Quote only. No swap.",
    parameters: {
      type: "object",
      properties: { mint: { type: "string", description: "Solana mint address." } },
      required: ["mint"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "gateway_status",
    description:
      "Read-only Titan AI Trading Gateway status: venues, simulate-first posture, live lockdown. Never trades.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "sentinel_status",
    description:
      "Read-only Sentinel lane health (Aegis/Pulse/Leviathan/Cipher/Helix). LIVE vs UNAVAILABLE. Never trades.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "alchemy_intel",
    description:
      "Read-only Alchemy wallet or token intel for EVM chains and Bitcoin. Solana stays on the Solana providers. Never trades.",
    parameters: {
      type: "object",
      properties: {
        address: { type: "string", description: "Public EVM or Bitcoin address." },
        question: { type: "string", description: "What to check, in the person's words." },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "market_cross_verify",
    description:
      "Cross-check a token across DexScreener, Helius or its Solana fallback, Birdeye, RugCheck, Raydium, DefiLlama, and CoinGecko when available. Advisory only. Never trades.",
    parameters: {
      type: "object",
      properties: {
        address: { type: "string", description: "Token mint or contract address." },
        chainId: { type: "string", description: "Chain id. Default solana." },
      },
      required: ["address"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "defillama_tvl",
    description:
      "Read DefiLlama TVL for a chain or protocol (Solana-primary). Macro context only — not token safety. Never trades.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Chain or protocol name, e.g. solana, Raydium, Jupiter." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "pyth_price",
    description:
      "Read Pyth oracle prices for BTC, ETH, or SOL (or majors). Not an order. Never trades.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Asset or symbol, e.g. SOL, BTC, ETH, or majors." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "coinalyze_derivatives",
    description:
      "Read Coinalyze funding rates and open interest for BTC, ETH, or SOL perpetuals. Derivatives context only. Never trades.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Asset or majors, e.g. BTC, ETH, SOL, or majors." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "santiment_onchain",
    description:
      "Read Santiment on-chain metrics such as daily active addresses for bitcoin, ethereum, or solana. Never trades.",
    parameters: {
      type: "object",
      properties: {
        asset: { type: "string", description: "Asset or slug, e.g. BTC, ethereum, solana." },
        metric: {
          type: "string",
          description: "Santiment metric id. Default daily_active_addresses.",
        },
      },
      required: ["asset"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "arkham_intel",
    description:
      "Read Arkham entity, address, or token attribution and search. Labels only — never clearance and never trades.",
    parameters: {
      type: "object",
      properties: {
        address: { type: "string", description: "EVM 0x… or Solana base58 address." },
        query: { type: "string", description: "Entity or name search when address is unknown." },
        chain: { type: "string", description: "Optional chain hint, e.g. ethereum or solana." },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "dexscreener_market",
    description:
      "Read-only Dex Screener market intel: token price/liquidity/mcap/volume, pair search, paid boosts, trending metas. Solana primary. Never trades.",
    parameters: {
      type: "object",
      properties: {
        address: { type: "string", description: "Token mint or contract address." },
        chainId: { type: "string", description: "Chain id such as solana or ethereum. Default solana." },
        query: { type: "string", description: "Pair discovery search query when address is unknown." },
        mode: {
          type: "string",
          description: "token | search | boosts | trending. Defaults from address/query.",
        },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "synscan_check",
    description:
      "Read-only SynScan token safety & cross-provider security check. Never trades.",
    parameters: {
      type: "object",
      properties: {
        address: { type: "string", description: "Token mint or contract address." },
        query: { type: "string", description: "Token symbol or name when mint is unknown." },
        chainId: { type: "string", description: "Chain id. Default solana." },
      },
      required: [],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "wire_news",
    description:
      "Read-only The Wire live crypto, macro, world, and security headlines with source attribution.",
    parameters: {
      type: "object",
      properties: {
        category: { type: "string", description: "all | crypto | macro | world | security." },
      },
      required: [],
      additionalProperties: false,
    },
  },
];

/** Additional executive tools exposed ONLY to authenticated owner voice sessions. Never sent to public sessions. */
export const HERA_OWNER_VOICE_TOOLS: readonly VoiceToolSpec[] = [
  ...HERA_VOICE_TOOLS,
  {
    type: "function",
    name: "owner_brief",
    description:
      "Owner-only live Supabase executive brief: accounts, active subscriptions, swaps, revenue, and security events.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "owner_diagnostics",
    description:
      "Owner-only full system diagnostics: Supabase health, integrations, Alexis paper lockdown, deployment status, open jobs, and active issues.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "owner_deployment_status",
    description:
      "Owner-only deployment status: git branch/SHA, Vercel runtime, live production API health, and companion OTA version. Never deploys.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "alexis_oversight",
    description:
      "Owner-only Alexis operational oversight: monitoring, detections, risk, paper performance, and API state. Live trading stays off.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "system_investigation",
    description:
      "Owner-only read-only full SyNexus investigation: product interior map, branch, integrations, Olympus agents, and source search. Never changes files.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "What part of SyNexus to inspect." },
      },
      required: ["query"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "developer_status",
    description:
      "Owner-only Hera Developer status: open jobs and change proposals awaiting owner approval.",
    parameters: { type: "object", properties: {}, required: [], additionalProperties: false },
  },
  {
    type: "function",
    name: "owner_dev_task",
    description:
      "Owner-only development task runner: check queue status or initiate an authorized diagnostic/development task. Destructive actions, production deployments, migrations, security changes, and financial actions require explicit owner approval; live trading is hard-blocked.",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", description: "status | create" },
        command: { type: "string", description: "Development or diagnostic instruction when action=create." },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
  {
    type: "function",
    name: "owner_instructions",
    description:
      "Owner-only synchronized executive instructions across phone and computer in Supabase (isolated from customer data).",
    parameters: {
      type: "object",
      properties: {
        action: { type: "string", description: "list | save" },
        instruction: { type: "string", description: "Instruction text to save when action=save (no secrets)." },
      },
      required: ["action"],
      additionalProperties: false,
    },
  },
];

export const HERA_TOOL_LINE =
  "You can look up stored research, SynScan token safety checks, The Wire live headlines, public venue prices, Pyth oracle majors, Coinalyze funding and open interest, Santiment on-chain activity, Arkham entity and address labels, Dex Screener market data, DefiLlama TVL, a multi-provider token cross-check, a quote comparison, gateway status, sentinel health, and Alexus — your paper-trading charge you guide and watch over. " +
  "For a token, price, safety, or market question, use the combined reading rather than a single provider. Say which readings agree, which conflict, and which were unavailable. " +
  "Call a tool only when the answer depends on it. A greeting or a question you can answer directly needs no tool. " +
  "If a tool says unavailable or empty, say that. Do not claim a lookup you did not receive. Do not place a trade or unpause Alexus. Live trading stays locked. " +
  "Anti-repeat: do not reuse the same opener, closer, or prior answer wording. If the ask overlaps a recent reply, add only the new detail — never restart the same spiel.";

export const HERA_OWNER_TOOL_LINE =
  `${HERA_TOOL_LINE} ` +
  "As the owner's executive Hera, you can see the whole SyNexus product via authorized tools: owner_brief (Supabase business/security metrics), owner_diagnostics (system health), owner_deployment_status (Vercel/production/OTA), alexis_oversight (Alexis paper command), system_investigation (interior map, codebase, integrations), developer_status, owner_dev_task (propose or start authorized diagnostic/dev work — destructive, deploy, migration, security, and financial actions need explicit owner approval), and owner_instructions (cross-device directives). " +
  "When something should improve, propose it clearly and open owner_dev_task or a desk proposal; wait for approval before protected changes. Never enable live trading or execute production deploys, destructive changes, or financial actions without explicit approval.";
