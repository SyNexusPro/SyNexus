/**
 * SyNScan EVM security screen via GoPlus token_security (not Alchemy metadata).
 * A clear screen is never a guarantee the token is safe.
 * Optimism is excluded. Bitcoin/BCH have no ERC security screen here.
 */
import { isEvmAddress } from "../alchemy/client.js";
import type { AlchemyNetworkId } from "../alchemy/networks.js";
import type { BuyScreen } from "./buyGate.js";
import { fetchGoPlusJson } from "./goplusClient.js";

export const GOPLUS_EVM_CHAIN_IDS: Partial<Record<AlchemyNetworkId, number>> = {
  "eth-mainnet": 1,
  "base-mainnet": 8453,
  "polygon-mainnet": 137,
  "bnb-mainnet": 56,
  "avalanche-mainnet": 43114,
  "arbitrum-mainnet": 42161,
  // testnets: GoPlus coverage is limited; still query eth/base sepolia via mainnet ids only when labeled
};

const CLEAR_NOTE =
  "GoPlus EVM screen found no listed block flags. That does not guarantee this token is safe.";
const UNLISTED_NOTE =
  "GoPlus has no current EVM record for this contract. Absence is not a safety clearance.";
const DOWN_NOTE =
  "The EVM security screen did not answer, so this token is not cleared. Metadata alone is never a clearance.";
const OPTIMISM_NOTE = "Optimism is excluded from SyNexus SyNScan routing.";

function flagOn(value: unknown): boolean {
  return value === 1 || value === "1" || value === true || value === "true";
}

function taxTooHigh(value: unknown, limit = 10): boolean {
  if (typeof value === "number") return value > limit;
  if (typeof value === "string") {
    const n = Number.parseFloat(value);
    return Number.isFinite(n) && n > limit;
  }
  return false;
}

export function goPlusChainIdForNetwork(network: AlchemyNetworkId): number | null {
  if (/optimism/i.test(network)) return null;
  return GOPLUS_EVM_CHAIN_IDS[network] ?? null;
}

export function screenFromGoPlusEvm(
  contract: string,
  payload: unknown,
  checkedAt: string,
  network: AlchemyNetworkId,
): BuyScreen {
  const body = payload && typeof payload === "object" ? (payload as { code?: unknown; result?: unknown }) : null;
  if (!body || body.code !== 1 || !body.result || typeof body.result !== "object") {
    return {
      kind: "buy",
      allowed: false,
      guarantee: false,
      checkedAt,
      listed: null,
      priceUsd: null,
      reasons: ["screening_unavailable"],
      note: DOWN_NOTE,
    };
  }
  const result = body.result as Record<string, unknown>;
  const row =
    result[contract] ??
    result[contract.toLowerCase()] ??
    result[Object.keys(result).find((k) => k.toLowerCase() === contract.toLowerCase()) || ""];
  if (!row || typeof row !== "object") {
    return {
      kind: "buy",
      allowed: false,
      guarantee: false,
      checkedAt,
      listed: false,
      priceUsd: null,
      reasons: ["no_current_record"],
      note: UNLISTED_NOTE,
    };
  }
  const token = row as Record<string, unknown>;
  const reasons: string[] = [];
  if (flagOn(token.is_honeypot)) reasons.push("honeypot");
  if (flagOn(token.is_blacklisted)) reasons.push("blacklisted");
  if (flagOn(token.is_in_ea_drop_list) || flagOn(token.is_airdrop_scam)) reasons.push("airdrop_scam");
  if (flagOn(token.selfdestruct)) reasons.push("selfdestruct");
  if (flagOn(token.is_mintable)) reasons.push("mintable");
  if (flagOn(token.hidden_owner)) reasons.push("hidden_owner");
  if (flagOn(token.can_take_back_ownership)) reasons.push("take_back_ownership");
  if (flagOn(token.transfer_pausable)) reasons.push("transfer_pausable");
  if (flagOn(token.is_proxy) && flagOn(token.owner_change_balance)) reasons.push("proxy_owner_balance_change");
  if (taxTooHigh(token.buy_tax)) reasons.push("high_buy_tax");
  if (taxTooHigh(token.sell_tax)) reasons.push("high_sell_tax");
  if (flagOn(token.cannot_buy)) reasons.push("cannot_buy");
  if (flagOn(token.cannot_sell_all)) reasons.push("cannot_sell_all");

  return {
    kind: "buy",
    allowed: reasons.length === 0,
    guarantee: false,
    checkedAt,
    listed: true,
    priceUsd: null,
    reasons,
    note:
      reasons.length === 0
        ? `${CLEAR_NOTE} network=${network}`
        : `GoPlus EVM blocked flags: ${reasons.join(", ")}. Not a guarantee of safety for other tokens.`,
  };
}

export async function assessEvmToken(
  contractAddress: string,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<BuyScreen & { network: AlchemyNetworkId; provider: "goplus"; alchemyMetadataNeverClears: true }> {
  const checkedAt = new Date().toISOString();
  const base = {
    network,
    provider: "goplus" as const,
    alchemyMetadataNeverClears: true as const,
  };
  if (/optimism/i.test(network)) {
    return {
      kind: "buy",
      allowed: false,
      guarantee: false,
      checkedAt,
      listed: null,
      priceUsd: null,
      reasons: ["optimism_excluded"],
      note: OPTIMISM_NOTE,
      ...base,
    };
  }
  if (!isEvmAddress(contractAddress)) {
    return {
      kind: "buy",
      allowed: false,
      guarantee: false,
      checkedAt,
      listed: null,
      priceUsd: null,
      reasons: ["invalid_contract"],
      note: "Invalid EVM contract address.",
      ...base,
    };
  }
  const chainId = goPlusChainIdForNetwork(network);
  if (!chainId) {
    return {
      kind: "buy",
      allowed: false,
      guarantee: false,
      checkedAt,
      listed: null,
      priceUsd: null,
      reasons: ["unsupported_network"],
      note: `No GoPlus EVM chain mapping for ${network}. Metadata is never a clearance.`,
      ...base,
    };
  }

  let goplus: unknown = null;
  let authNote = "";
  try {
    const reading = await fetchGoPlusJson(
      `/token_security/${chainId}?contract_addresses=${encodeURIComponent(contractAddress)}`,
      env,
      fetchImpl,
    );
    goplus = reading.ok ? reading.body : null;
    authNote = reading.authenticated ? " GoPlus authenticated security reading." : " GoPlus public security reading.";
  } catch {
    goplus = null;
  }

  const screen = screenFromGoPlusEvm(contractAddress, goplus, checkedAt, network);
  return {
    ...screen,
    note: `${screen.note}${authNote}`,
    ...base,
  };
}
