/**
 * Alchemy Token API portfolio builder for Titan (balances + metadata + history).
 * Read-only. Noncustodial. No signing.
 */
import {
  getAssetTransfers,
  getNativeBalance,
  getTokenBalances,
  getTokenMetadata,
  getUtxoWallet,
  isEvmAddress,
  isUtxoAddress,
  type AlchemyNetwork,
  type AlchemyTokenMeta,
  type AlchemyTransfer,
} from "./client.js";
import { getNetworkDef, type AlchemyNetworkId } from "./networks.js";
import { selectChainProvider } from "./providerRouter.js";

export type EnrichedTokenHolding = {
  contractAddress: string;
  tokenBalance: string | null;
  metadata: Pick<AlchemyTokenMeta, "name" | "symbol" | "decimals" | "logo"> | null;
};

export type AlchemyPortfolio = {
  ok: boolean;
  address: string;
  network: AlchemyNetworkId;
  provider: ReturnType<typeof selectChainProvider>;
  nativeBalanceWei: string | null;
  tokens: EnrichedTokenHolding[];
  transfers: AlchemyTransfer[];
  cached: boolean;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  note: string;
  liveTrading: false;
  noncustodial: true;
};

function isNonZeroHex(balance: string | null): boolean {
  if (!balance) return false;
  if (balance === "0x" || /^0x0+$/i.test(balance)) return false;
  return true;
}

export async function buildAlchemyPortfolio(input: {
  address: string;
  network?: AlchemyNetworkId;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
  enrichMetadataLimit?: number;
}): Promise<AlchemyPortfolio> {
  const env = input.env || process.env;
  const fetchImpl = input.fetchImpl || fetch;
  const network = (input.network || "eth-mainnet") as AlchemyNetwork;
  const provider = selectChainProvider({ network, addressHint: input.address, env });
  const def = getNetworkDef(network);
  const enrichLimit = Math.max(0, Math.min(input.enrichMetadataLimit ?? 8, 20));

  if (def.family === "solana") {
    return {
      ok: false,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: null,
      tokens: [],
      transfers: [],
      cached: false,
      freshness: "UNAVAILABLE",
      note: "Solana portfolios are not served here. Helius is disabled for now; use the owner Solana paths — Alchemy Solana is fallback only.",
      liveTrading: false,
      noncustodial: true,
    };
  }

  if (def.family === "utxo") {
    if (!isUtxoAddress(input.address)) {
      return {
        ok: false,
        address: input.address,
        network,
        provider,
        nativeBalanceWei: null,
        tokens: [],
        transfers: [],
        cached: false,
        freshness: "UNAVAILABLE",
        note: "Invalid BTC/BCH address.",
        liveTrading: false,
        noncustodial: true,
      };
    }
    const wallet = await getUtxoWallet(
      env,
      input.address,
      network as "bitcoin-mainnet" | "bitcoin-cash-mainnet",
      fetchImpl,
    );
    return {
      ok: wallet.ok,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: wallet.balance,
      tokens: [],
      transfers: [],
      cached: wallet.cached,
      freshness: wallet.cached ? "CACHED" : wallet.ok ? "LIVE" : "UNAVAILABLE",
      note: wallet.note,
      liveTrading: false,
      noncustodial: true,
    };
  }

  if (!isEvmAddress(input.address)) {
    return {
      ok: false,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: null,
      tokens: [],
      transfers: [],
      cached: false,
      freshness: "UNAVAILABLE",
      note: "EVM 0x address required.",
      liveTrading: false,
      noncustodial: true,
    };
  }

  if (provider.primary !== "alchemy") {
    return {
      ok: false,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: null,
      tokens: [],
      transfers: [],
      cached: false,
      freshness: "UNAVAILABLE",
      note: provider.reason,
      liveTrading: false,
      noncustodial: true,
    };
  }

  try {
    const wallet = await getTokenBalances(env, input.address, network, "erc20", fetchImpl);
    const nonZero = wallet.tokens.filter((t) => isNonZeroHex(t.tokenBalance));
    const toEnrich = nonZero.slice(0, enrichLimit);
    const metas = await Promise.all(
      toEnrich.map((t) =>
        getTokenMetadata(env, t.contractAddress, network, fetchImpl).catch(() => null),
      ),
    );
    const tokens: EnrichedTokenHolding[] = nonZero.map((t) => {
      const idx = toEnrich.findIndex(
        (x) => x.contractAddress.toLowerCase() === t.contractAddress.toLowerCase(),
      );
      const meta = idx >= 0 ? metas[idx] : null;
      return {
        contractAddress: t.contractAddress,
        tokenBalance: t.tokenBalance,
        metadata: meta?.ok
          ? {
              name: meta.name,
              symbol: meta.symbol,
              decimals: meta.decimals,
              logo: meta.logo,
            }
          : null,
      };
    });

    const transfers = await getAssetTransfers(env, input.address, network, fetchImpl).catch(
      () => [] as AlchemyTransfer[],
    );
    const native =
      wallet.nativeBalanceWei ??
      (await getNativeBalance(env, input.address, network, fetchImpl).catch(() => null));

    return {
      ok: wallet.ok,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: native,
      tokens,
      transfers,
      cached: wallet.cached,
      freshness: wallet.cached ? "CACHED" : "LIVE",
      note: `Alchemy ${def.label} Token API portfolio. Noncustodial read-only. Helius is disabled for now.`,
      liveTrading: false,
      noncustodial: true,
    };
  } catch (err) {
    return {
      ok: false,
      address: input.address,
      network,
      provider,
      nativeBalanceWei: null,
      tokens: [],
      transfers: [],
      cached: false,
      freshness: "UNAVAILABLE",
      note: err instanceof Error ? err.message : "alchemy_unreachable",
      liveTrading: false,
      noncustodial: true,
    };
  }
}
