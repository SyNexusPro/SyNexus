import { alchemyWebhookSigningKey } from "./config.js";
import { parseAlchemyAddressActivity } from "./parse.js";
import { noteAlchemyWebhookRequest } from "./rateLimit.js";
import { isValidAlchemyWebhookSignature } from "./signature.js";
import { storeAlchemyActivityEvent } from "./store.js";
import type { AlchemyNetworkId } from "../networks.js";
import { isAlchemyNetworkId } from "../networks.js";

export type ReceiveResult = {
  status: number;
  body: Record<string, unknown>;
};

function clientIp(headers: Record<string, string | string[] | undefined>, fallback = "unknown"): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string") {
    const hop = raw.split(",")[0]?.trim() ?? "";
    if (hop && hop.length <= 80) return hop;
  }
  return fallback;
}

function networkHintFromPayload(payload: unknown): AlchemyNetworkId | null {
  if (!payload || typeof payload !== "object") return null;
  const root = payload as Record<string, unknown>;
  const event = root.event && typeof root.event === "object" ? (root.event as Record<string, unknown>) : root;
  const raw = typeof event.network === "string" ? event.network : typeof root.network === "string" ? root.network : "";
  const normalized = raw.trim().toLowerCase().replace(/_/g, "-");
  // Alchemy often sends ETH_MAINNET / BASE_MAINNET
  const mapped = normalized
    .replace("eth-mainnet", "eth-mainnet")
    .replace("ethereum-mainnet", "eth-mainnet")
    .replace("base-mainnet", "base-mainnet")
    .replace("matic-mainnet", "polygon-mainnet")
    .replace("polygon-mainnet", "polygon-mainnet")
    .replace("arb-mainnet", "arbitrum-mainnet")
    .replace("arbitrum-mainnet", "arbitrum-mainnet")
    .replace("avax-mainnet", "avalanche-mainnet")
    .replace("bnb-mainnet", "bnb-mainnet")
    .replace("bsc-mainnet", "bnb-mainnet")
    .replace("solana-mainnet", "solana-mainnet")
    .replace("sol-mainnet", "solana-mainnet")
    .replace("eth-sepolia", "eth-sepolia")
    .replace("base-sepolia", "base-sepolia");
  return isAlchemyNetworkId(mapped) ? mapped : null;
}

/**
 * Process a raw Address Activity webhook delivery.
 * Always verifies signature when a signing key is configured (fail closed).
 */
export async function receiveAlchemyAddressActivityWebhook(input: {
  env: Record<string, string | undefined>;
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  rawBody: string;
  remoteAddress?: string;
}): Promise<ReceiveResult> {
  if ((input.method || "POST").toUpperCase() !== "POST") {
    return { status: 405, body: { error: "method_not_allowed" } };
  }

  const ip = clientIp(input.headers, input.remoteAddress || "unknown");
  const rate = noteAlchemyWebhookRequest(ip);
  if (!rate.ok) {
    return {
      status: 429,
      body: { error: "rate_limited", retryAfterSec: rate.retryAfterSec },
    };
  }

  // Soft size guard (~1 MiB)
  if (input.rawBody.length > 1_000_000) {
    return { status: 413, body: { error: "body_too_large" } };
  }

  let payload: unknown = null;
  try {
    payload = JSON.parse(input.rawBody);
  } catch {
    return { status: 400, body: { error: "invalid_json" } };
  }

  const networkHint = networkHintFromPayload(payload);
  const signingKey = alchemyWebhookSigningKey(input.env, networkHint);
  if (!signingKey) {
    return {
      status: 503,
      body: {
        error: "signing_key_unconfigured",
        hint: "Set ALCHEMY_WEBHOOK_SIGNING_KEY from the Alchemy webhook detail page.",
      },
    };
  }

  const signature = input.headers["x-alchemy-signature"];
  if (!isValidAlchemyWebhookSignature(input.rawBody, signature, signingKey)) {
    return { status: 401, body: { error: "invalid_signature" } };
  }

  const rows = parseAlchemyAddressActivity(payload);
  let inserted = 0;
  let duplicates = 0;
  let backend: "supabase" | "memory" | "none" = "none";

  for (const row of rows) {
    const result = await storeAlchemyActivityEvent(input.env, row);
    backend = result.backend;
    if (result.duplicate) duplicates += 1;
    else if (result.stored) inserted += 1;
  }

  return {
    status: 200,
    body: {
      ok: true,
      received: rows.length,
      inserted,
      duplicates,
      backend,
      readOnly: true,
      liveTrading: false,
    },
  };
}
