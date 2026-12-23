/**
 * Server-only Alchemy multi-network client for Titan AI (Hera / Alexis / SynScan).
 * Read-only — never signs, broadcasts, or places orders.
 * Helius is disabled for now; Alchemy Solana is a fallback read path.
 * Optimism is not supported.
 */
import type { HeraIntelEnv } from "../hera/partnerAuth.js";
import { heliusConfigured } from "../helius/client.js";
import {
  ALCHEMY_NETWORKS,
  getNetworkDef,
  isAlchemyNetworkId,
  type AlchemyNetworkId,
  type AlchemyNetworkDef,
} from "./networks.js";
import {
  noteAlchemyCacheHit,
  noteAlchemyCall,
  noteAlchemyError,
  resetAlchemyUsage,
  alchemyUsageSnapshot,
} from "./usage.js";

export type AlchemyNetwork = AlchemyNetworkId;

export type AlchemyProbe = {
  configured: boolean;
  ok: boolean;
  network: AlchemyNetworkId;
  blockNumber: number | null;
  reason: "ready" | "not_configured" | "unreachable" | "rate_limited" | "testnet_isolated";
  source: string;
  family: AlchemyNetworkDef["family"];
  lane: AlchemyNetworkDef["lane"];
  failoverUsed: boolean;
};

export type AlchemyTokenBalance = {
  contractAddress: string;
  tokenBalance: string | null;
  error: string | null;
};

export type AlchemyWalletTokens = {
  ok: boolean;
  address: string;
  network: AlchemyNetworkId;
  nativeBalanceWei: string | null;
  tokens: AlchemyTokenBalance[];
  cached: boolean;
  family: AlchemyNetworkDef["family"];
};

export type AlchemyTransfer = {
  hash: string | null;
  from: string | null;
  to: string | null;
  value: number | null;
  asset: string | null;
  category: string | null;
  blockNum: string | null;
};

export type AlchemyTokenMeta = {
  ok: boolean;
  contractAddress: string;
  name: string | null;
  symbol: string | null;
  decimals: number | null;
  logo: string | null;
};

export type AlchemyNft = {
  contractAddress: string | null;
  tokenId: string | null;
  name: string | null;
  tokenType: string | null;
};

export type UtxoWallet = {
  ok: boolean;
  address: string;
  network: AlchemyNetworkId;
  balance: string | null;
  unit: "sats" | "unknown";
  cached: boolean;
  note: string;
};

type FetchLike = typeof fetch;
type CacheEntry = { at: number; payload: unknown };
type RateBucket = { count: number; resetAt: number };

const cache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 12_000;
const CACHE_MAX = 400;
const rateBuckets = new Map<string, RateBucket>();
const RATE_LIMIT = 48;
const RATE_WINDOW_MS = 60_000;

const ETH_ADDRESS = /^0x[a-fA-F0-9]{40}$/;
const HEX_QTY = /^0x[0-9a-fA-F]+$/;
/** Loose BTC/BCH address forms — validation is best-effort; RPC decides. */
const UTXO_ADDRESS = /^(bc1|[13]|bitcoincash:|q|p)[a-zA-HJ-NP-Z0-9]{14,100}$/i;

function keyFrom(env: HeraIntelEnv): string {
  const key = env.ALCHEMY_API_KEY;
  return typeof key === "string" ? key.trim() : "";
}

function takeRate(network: AlchemyNetworkId): { ok: true } | { ok: false; retryAfterSec: number } {
  const now = Date.now();
  const bucket = rateBuckets.get(network);
  if (!bucket || now >= bucket.resetAt) {
    rateBuckets.set(network, { count: 1, resetAt: now + RATE_WINDOW_MS });
    return { ok: true };
  }
  if (bucket.count >= RATE_LIMIT) {
    return { ok: false, retryAfterSec: Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) };
  }
  bucket.count += 1;
  return { ok: true };
}

function cacheGet<T>(key: string): T | null {
  const hit = cache.get(key);
  if (!hit) return null;
  if (Date.now() - hit.at > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return hit.payload as T;
}

function cacheSet(key: string, payload: unknown): void {
  if (cache.size >= CACHE_MAX) {
    const first = cache.keys().next().value;
    if (first) cache.delete(first);
  }
  cache.set(key, { at: Date.now(), payload });
}

export function resetAlchemyClientState(): void {
  cache.clear();
  rateBuckets.clear();
  resetAlchemyUsage();
}

export { alchemyUsageSnapshot };

export function isEvmAddress(value: string): boolean {
  return ETH_ADDRESS.test(value.trim());
}

export function isUtxoAddress(value: string): boolean {
  return UTXO_ADDRESS.test(value.trim());
}

export function redactAlchemy(text: string, env?: HeraIntelEnv): string {
  let out = text
    .replace(/g\.alchemy\.com\/v2\/[A-Za-z0-9_-]+/gi, "g.alchemy.com/v2/redacted")
    .replace(/alchemy\.com\/v2\/[A-Za-z0-9_-]+/gi, "alchemy.com/v2/redacted");
  const key = env ? keyFrom(env) : "";
  if (key.length > 0) out = out.split(key).join("redacted");
  return out;
}

function bitcoinCashDisabled(env: HeraIntelEnv): boolean {
  if (String(env.ALCHEMY_BITCOIN_CASH_DISABLED || "").trim().toLowerCase() === "true") return true;
  const explicit = typeof env.ALCHEMY_BITCOIN_CASH_RPC_URL === "string" ? env.ALCHEMY_BITCOIN_CASH_RPC_URL.trim() : "";
  // Refuse misconfigured BCH URLs that actually point at Bitcoin mainnet.
  if (explicit && /bitcoin-mainnet\.g\.alchemy\.com/i.test(explicit)) return true;
  if (!explicit) return true; // require verified explicit BCH URL
  return false;
}

export function alchemyHttpEndpoint(
  env: HeraIntelEnv,
  network: AlchemyNetworkId = "eth-mainnet",
): string | null {
  const def = getNetworkDef(network);
  if (network === "bitcoin-cash-mainnet" && bitcoinCashDisabled(env)) return null;

  const explicit = typeof env[def.envVar] === "string" ? String(env[def.envVar]).trim() : "";
  if (explicit.startsWith("https://")) {
    if (network === "bitcoin-cash-mainnet" && /bitcoin-mainnet\.g\.alchemy\.com/i.test(explicit)) return null;
    return explicit;
  }

  // Solana / UTXO require explicit URLs (do not invent hosts that may not match the owner's app).
  if (def.family === "solana") return null;
  if (def.family === "utxo") {
    // Bitcoin Cash: never auto-derive until explicitly enabled with a verified URL.
    if (network === "bitcoin-cash-mainnet") return null;
    const key = keyFrom(env);
    if (!key || !def.derivedHost) return null;
    return `https://${def.derivedHost}/v2/${key}`;
  }

  const key = keyFrom(env);
  if (!key || !def.derivedHost) return null;
  return `https://${def.derivedHost}/v2/${key}`;
}

export function alchemyEndpointSource(env: HeraIntelEnv, network: AlchemyNetworkId): string {
  const def = getNetworkDef(network);
  const explicit = typeof env[def.envVar] === "string" ? String(env[def.envVar]).trim() : "";
  if (explicit.startsWith("https://")) return def.envVar;
  if (keyFrom(env) && def.family !== "solana") return "ALCHEMY_API_KEY";
  return "none";
}

export function alchemyConfigured(env: HeraIntelEnv): boolean {
  return Boolean(alchemyHttpEndpoint(env, "eth-mainnet"));
}

export function alchemySolanaConfigured(env: HeraIntelEnv): boolean {
  return Boolean(alchemyHttpEndpoint(env, "solana-mainnet"));
}

export function alchemyBaseConfigured(env: HeraIntelEnv): boolean {
  return Boolean(alchemyHttpEndpoint(env, "base-mainnet"));
}

export function alchemyNetworkConfigured(env: HeraIntelEnv, network: AlchemyNetworkId): boolean {
  return Boolean(alchemyHttpEndpoint(env, network));
}

/** Failover: prefer explicit URL; if RPC fails later, callers may retry derived key URL for EVM. */
function endpointCandidates(env: HeraIntelEnv, network: AlchemyNetworkId): string[] {
  const def = getNetworkDef(network);
  const out: string[] = [];
  const explicit = typeof env[def.envVar] === "string" ? String(env[def.envVar]).trim() : "";
  if (explicit.startsWith("https://")) out.push(explicit);
  if (def.family === "evm" || def.family === "utxo") {
    const key = keyFrom(env);
    if (key && def.derivedHost) {
      const derived = `https://${def.derivedHost}/v2/${key}`;
      if (!out.includes(derived)) out.push(derived);
    }
  }
  return out;
}

async function rpcOnce(
  endpoint: string,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike,
  env: HeraIntelEnv,
): Promise<unknown> {
  let response: Response;
  try {
    response = await fetchImpl(endpoint, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      signal: AbortSignal.timeout(12_000),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "alchemy_unreachable";
    throw new Error(redactAlchemy(message, env));
  }
  if (response.status === 429) throw new Error("alchemy_rate_limited:60");
  const payload = (await response.json().catch(() => null)) as
    | { result?: unknown; error?: { message?: unknown } }
    | null;
  if (!response.ok || !payload || payload.error) {
    const message =
      typeof payload?.error?.message === "string" ? payload.error.message : "alchemy_unreachable";
    throw new Error(redactAlchemy(message, env));
  }
  return payload.result;
}

async function rpc(
  env: HeraIntelEnv,
  network: AlchemyNetworkId,
  method: string,
  params: unknown[],
  fetchImpl: FetchLike,
): Promise<{ result: unknown; failoverUsed: boolean }> {
  const rate = takeRate(network);
  if (!rate.ok) {
    noteAlchemyError(network, true);
    throw new Error(`alchemy_rate_limited:${rate.retryAfterSec}`);
  }

  const cacheKey = `${network}|${method}|${JSON.stringify(params)}`;
  const cached = cacheGet<unknown>(cacheKey);
  if (cached !== null) {
    noteAlchemyCacheHit(network);
    return { result: cached, failoverUsed: false };
  }

  const candidates = endpointCandidates(env, network);
  if (!candidates.length) throw new Error("alchemy_not_configured");

  let lastError: Error | null = null;
  for (let i = 0; i < candidates.length; i += 1) {
    try {
      noteAlchemyCall(network);
      const result = await rpcOnce(candidates[i]!, method, params, fetchImpl, env);
      cacheSet(cacheKey, result);
      return { result, failoverUsed: i > 0 };
    } catch (err) {
      lastError = err instanceof Error ? err : new Error("alchemy_unreachable");
      if (lastError.message.startsWith("alchemy_rate_limited")) {
        noteAlchemyError(network, true);
        throw lastError;
      }
    }
  }
  noteAlchemyError(network, false);
  throw lastError || new Error("alchemy_unreachable");
}

export async function probeAlchemy(
  env: HeraIntelEnv,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<AlchemyProbe> {
  const def = getNetworkDef(network);
  const source = alchemyEndpointSource(env, network);
  if (!endpointCandidates(env, network).length) {
    return {
      configured: false,
      ok: false,
      network,
      blockNumber: null,
      reason: "not_configured",
      source,
      family: def.family,
      lane: def.lane,
      failoverUsed: false,
    };
  }
  try {
    if (def.capabilities.probeMethod === "getSlot") {
      const { result, failoverUsed } = await rpc(env, network, "getSlot", [], fetchImpl);
      const n = typeof result === "number" ? result : null;
      return {
        configured: true,
        ok: n != null,
        network,
        blockNumber: n,
        reason: n != null ? "ready" : "unreachable",
        source,
        family: def.family,
        lane: def.lane,
        failoverUsed,
      };
    }
    if (def.capabilities.probeMethod === "getblockcount") {
      const { result, failoverUsed } = await rpc(env, network, "getblockcount", [], fetchImpl);
      const n = typeof result === "number" ? result : null;
      return {
        configured: true,
        ok: n != null,
        network,
        blockNumber: n,
        reason: n != null ? "ready" : "unreachable",
        source,
        family: def.family,
        lane: def.lane,
        failoverUsed,
      };
    }
    const { result, failoverUsed } = await rpc(env, network, "eth_blockNumber", [], fetchImpl);
    if (typeof result !== "string" || !HEX_QTY.test(result)) {
      return {
        configured: true,
        ok: false,
        network,
        blockNumber: null,
        reason: "unreachable",
        source,
        family: def.family,
        lane: def.lane,
        failoverUsed,
      };
    }
    return {
      configured: true,
      ok: true,
      network,
      blockNumber: Number.parseInt(result, 16),
      reason: "ready",
      source,
      family: def.family,
      lane: def.lane,
      failoverUsed,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message.startsWith("alchemy_rate_limited")) {
      return {
        configured: true,
        ok: false,
        network,
        blockNumber: null,
        reason: "rate_limited",
        source,
        family: def.family,
        lane: def.lane,
        failoverUsed: false,
      };
    }
    return {
      configured: true,
      ok: false,
      network,
      blockNumber: null,
      reason: "unreachable",
      source,
      family: def.family,
      lane: def.lane,
      failoverUsed: false,
    };
  }
}

export async function getNativeBalance(
  env: HeraIntelEnv,
  address: string,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<string | null> {
  const def = getNetworkDef(network);
  if (def.family !== "evm" || !isEvmAddress(address)) return null;
  const { result } = await rpc(env, network, "eth_getBalance", [address, "latest"], fetchImpl);
  return typeof result === "string" && HEX_QTY.test(result) ? result : null;
}

export async function getTokenBalances(
  env: HeraIntelEnv,
  address: string,
  network: AlchemyNetworkId = "eth-mainnet",
  tokenSpec: "erc20" | string[] = "erc20",
  fetchImpl: FetchLike = fetch,
): Promise<AlchemyWalletTokens> {
  const def = getNetworkDef(network);
  if (def.family !== "evm" || !def.capabilities.tokenBalances || !isEvmAddress(address)) {
    return {
      ok: false,
      address,
      network,
      nativeBalanceWei: null,
      tokens: [],
      cached: false,
      family: def.family,
    };
  }
  const cacheKey = `wallet|${network}|${address.toLowerCase()}|${JSON.stringify(tokenSpec)}`;
  const hit = cacheGet<AlchemyWalletTokens>(cacheKey);
  if (hit) return { ...hit, cached: true };

  const nativeBalanceWei = await getNativeBalance(env, address, network, fetchImpl).catch(() => null);
  const { result } = await rpc(env, network, "alchemy_getTokenBalances", [address, tokenSpec], fetchImpl);
  const row = result && typeof result === "object" ? (result as { tokenBalances?: unknown }).tokenBalances : null;
  const tokens: AlchemyTokenBalance[] = [];
  if (Array.isArray(row)) {
    for (const item of row.slice(0, 100)) {
      if (!item || typeof item !== "object") continue;
      const t = item as { contractAddress?: unknown; tokenBalance?: unknown; error?: unknown };
      if (typeof t.contractAddress !== "string" || !isEvmAddress(t.contractAddress)) continue;
      tokens.push({
        contractAddress: t.contractAddress,
        tokenBalance: typeof t.tokenBalance === "string" ? t.tokenBalance : null,
        error: typeof t.error === "string" ? t.error : null,
      });
    }
  }
  const out: AlchemyWalletTokens = {
    ok: true,
    address,
    network,
    nativeBalanceWei,
    tokens,
    cached: false,
    family: "evm",
  };
  cacheSet(cacheKey, out);
  return out;
}

function mapTransferRows(transfers: unknown): AlchemyTransfer[] {
  if (!Array.isArray(transfers)) return [];
  return transfers.slice(0, 20).flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const t = item as Record<string, unknown>;
    return [
      {
        hash: typeof t.hash === "string" ? t.hash : null,
        from: typeof t.from === "string" ? t.from : null,
        to: typeof t.to === "string" ? t.to : null,
        value: typeof t.value === "number" ? t.value : null,
        asset: typeof t.asset === "string" ? t.asset : null,
        category: typeof t.category === "string" ? t.category : null,
        blockNum: typeof t.blockNum === "string" ? t.blockNum : null,
      },
    ];
  });
}

export async function getAssetTransfers(
  env: HeraIntelEnv,
  address: string,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<AlchemyTransfer[]> {
  const def = getNetworkDef(network);
  if (def.family !== "evm" || !def.capabilities.transfers || !isEvmAddress(address)) return [];
  const category = ["external", "erc20", "erc721", "erc1155"];
  const base = {
    fromBlock: "0x0",
    toBlock: "latest",
    category,
    withMetadata: false,
    excludeZeroValue: true,
    maxCount: "0x14",
    order: "desc" as const,
  };

  const [outgoing, incoming] = await Promise.all([
    rpc(env, network, "alchemy_getAssetTransfers", [{ ...base, fromAddress: address }], fetchImpl)
      .then((r) => mapTransferRows((r.result as { transfers?: unknown } | null)?.transfers))
      .catch(() => [] as AlchemyTransfer[]),
    rpc(env, network, "alchemy_getAssetTransfers", [{ ...base, toAddress: address }], fetchImpl)
      .then((r) => mapTransferRows((r.result as { transfers?: unknown } | null)?.transfers))
      .catch(() => [] as AlchemyTransfer[]),
  ]);

  const seen = new Set<string>();
  const merged: AlchemyTransfer[] = [];
  for (const row of [...outgoing, ...incoming]) {
    const key = `${row.hash || ""}|${row.from || ""}|${row.to || ""}|${row.category || ""}|${row.asset || ""}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(row);
    if (merged.length >= 20) break;
  }
  return merged;
}

export async function getTokenMetadata(
  env: HeraIntelEnv,
  contractAddress: string,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<AlchemyTokenMeta> {
  const def = getNetworkDef(network);
  if (def.family !== "evm" || !def.capabilities.tokenMetadata || !isEvmAddress(contractAddress)) {
    return { ok: false, contractAddress, name: null, symbol: null, decimals: null, logo: null };
  }
  const { result } = await rpc(env, network, "alchemy_getTokenMetadata", [contractAddress], fetchImpl);
  if (!result || typeof result !== "object") {
    return { ok: false, contractAddress, name: null, symbol: null, decimals: null, logo: null };
  }
  const row = result as { name?: unknown; symbol?: unknown; decimals?: unknown; logo?: unknown };
  return {
    ok: true,
    contractAddress,
    name: typeof row.name === "string" ? row.name.slice(0, 64) : null,
    symbol: typeof row.symbol === "string" ? row.symbol.slice(0, 24) : null,
    decimals: typeof row.decimals === "number" ? row.decimals : null,
    logo: typeof row.logo === "string" ? row.logo.slice(0, 300) : null,
  };
}

export async function getNftsForOwner(
  env: HeraIntelEnv,
  owner: string,
  network: AlchemyNetworkId = "eth-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<AlchemyNft[]> {
  const def = getNetworkDef(network);
  if (def.family !== "evm" || !def.capabilities.nfts || !isEvmAddress(owner)) return [];
  try {
    const { result } = await rpc(
      env,
      network,
      "alchemy_getNfts",
      [{ owner, withMetadata: true, pageSize: 20 }],
      fetchImpl,
    );
    const owned = result && typeof result === "object" ? (result as { ownedNfts?: unknown }).ownedNfts : null;
    if (!Array.isArray(owned)) return [];
    return owned.slice(0, 20).flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const nft = item as {
        contract?: { address?: unknown };
        id?: { tokenId?: unknown };
        title?: unknown;
        name?: unknown;
        tokenType?: unknown;
        contractMetadata?: { tokenType?: unknown };
      };
      const contractAddress =
        typeof nft.contract?.address === "string" && isEvmAddress(nft.contract.address)
          ? nft.contract.address
          : null;
      const tokenId = typeof nft.id?.tokenId === "string" ? nft.id.tokenId : null;
      const name =
        (typeof nft.title === "string" && nft.title) ||
        (typeof nft.name === "string" && nft.name) ||
        null;
      const tokenType =
        (typeof nft.tokenType === "string" && nft.tokenType) ||
        (typeof nft.contractMetadata?.tokenType === "string" && nft.contractMetadata.tokenType) ||
        null;
      return [{ contractAddress, tokenId, name: name ? name.slice(0, 80) : null, tokenType }];
    });
  } catch {
    return [];
  }
}

/** Bitcoin / Bitcoin Cash wallet adapter (separate from EVM). Read-only. */
export async function getUtxoWallet(
  env: HeraIntelEnv,
  address: string,
  network: "bitcoin-mainnet" | "bitcoin-cash-mainnet",
  fetchImpl: FetchLike = fetch,
): Promise<UtxoWallet> {
  const def = getNetworkDef(network);
  if (network === "bitcoin-cash-mainnet" && bitcoinCashDisabled(env)) {
    return {
      ok: false,
      address,
      network,
      balance: null,
      unit: "sats",
      cached: false,
      note: "Bitcoin Cash integration disabled until ALCHEMY_BITCOIN_CASH_RPC_URL is a verified BCH endpoint (not bitcoin-mainnet).",
    };
  }
  if (def.family !== "utxo") {
    return {
      ok: false,
      address,
      network,
      balance: null,
      unit: "unknown",
      cached: false,
      note: "Not a UTXO network.",
    };
  }
  if (!isUtxoAddress(address)) {
    return {
      ok: false,
      address,
      network,
      balance: null,
      unit: "sats",
      cached: false,
      note: "Address shape not recognized for BTC/BCH.",
    };
  }
  const cacheKey = `utxo|${network}|${address}`;
  const hit = cacheGet<UtxoWallet>(cacheKey);
  if (hit) return { ...hit, cached: true };

  // Try Alchemy-style helpers then fail soft — plans differ.
  const methods: Array<{ method: string; params: unknown[] }> = [
    { method: "bb_getbalance", params: [address] },
    { method: "getaddressbalance", params: [address] },
  ];
  for (const attempt of methods) {
    try {
      const { result } = await rpc(env, network, attempt.method, attempt.params, fetchImpl);
      let balance: string | null = null;
      if (typeof result === "number" || typeof result === "string") balance = String(result);
      else if (result && typeof result === "object") {
        const row = result as { balance?: unknown; confirmed?: unknown };
        if (typeof row.balance === "number" || typeof row.balance === "string") balance = String(row.balance);
        else if (typeof row.confirmed === "number" || typeof row.confirmed === "string") {
          balance = String(row.confirmed);
        }
      }
      const out: UtxoWallet = {
        ok: balance != null,
        address,
        network,
        balance,
        unit: "sats",
        cached: false,
        note: `Read-only ${def.label} balance via ${attempt.method}. Not a transaction.`,
      };
      cacheSet(cacheKey, out);
      return out;
    } catch {
      /* try next */
    }
  }
  return {
    ok: false,
    address,
    network,
    balance: null,
    unit: "sats",
    cached: false,
    note: `${def.label} endpoint reachable for probes may still lack address-balance methods on this plan.`,
  };
}

export function multichainStatus(env: HeraIntelEnv): {
  primaryNetwork: "solana";
  solanaPrimaryProvider: "helius" | "none";
  optimism: "excluded";
  configured: Record<AlchemyNetworkId, boolean>;
  mainnetConfigured: number;
  testnetConfigured: number;
  note: string;
} {
  const configured = {} as Record<AlchemyNetworkId, boolean>;
  let mainnetConfigured = 0;
  let testnetConfigured = 0;
  for (const n of ALCHEMY_NETWORKS) {
    const ok = Boolean(alchemyHttpEndpoint(env, n.id));
    configured[n.id] = ok;
    if (ok && n.lane === "mainnet") mainnetConfigured += 1;
    if (ok && n.lane === "testnet") testnetConfigured += 1;
  }
  return {
    primaryNetwork: "solana",
    solanaPrimaryProvider: heliusConfigured(env) ? "helius" : "none",
    optimism: "excluded",
    configured,
    mainnetConfigured,
    testnetConfigured,
    note: "Helius is disabled for now; Solana reads use the Flux/Alchemy/public RPC fallback chain. Alchemy expands EVM/UTXO read-only intel. Testnets stay isolated. Optimism is not configured.",
  };
}

export async function probeAllAlchemyNetworks(
  env: HeraIntelEnv,
  fetchImpl: FetchLike = fetch,
  options: { includeTestnets?: boolean } = {},
): Promise<AlchemyProbe[]> {
  const includeTestnets = options.includeTestnets !== false;
  const list = ALCHEMY_NETWORKS.filter((n) => includeTestnets || n.lane === "mainnet");
  const out: AlchemyProbe[] = [];
  for (const n of list) {
    out.push(await probeAlchemy(env, n.id, fetchImpl));
  }
  return out;
}

export function assertNotOptimism(network: string): void {
  if (/optimism|op-mainnet|opt-mainnet/i.test(network)) {
    throw new Error("optimism_excluded");
  }
  if (!isAlchemyNetworkId(network)) {
    throw new Error(`unsupported_alchemy_network:${network}`);
  }
}
