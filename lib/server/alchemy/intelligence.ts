/**
 * Alchemy → Hera / Alexis / SynScan briefing helpers (read-only, multi-network).
 * Solana wallet intel: Helius is disabled for now; Solana reads use the fallback RPC chain.
 */
import {
  alchemyConfigured,
  getNativeBalance,
  getNftsForOwner,
  getTokenMetadata,
  getUtxoWallet,
  isEvmAddress,
  isUtxoAddress,
  multichainStatus,
  probeAlchemy,
  probeAllAlchemyNetworks,
  type AlchemyNetwork,
} from "./client.js";
import { buildAlchemyPortfolio } from "./portfolio.js";
import { selectChainProvider } from "./providerRouter.js";
import { detectNetworkFromText, getNetworkDef, type AlchemyNetworkId } from "./networks.js";
import { alchemyUsageSnapshot } from "./usage.js";
import { heliusConfigured } from "../helius/client.js";

export type AlchemyChainBrief = {
  at: string;
  provider: "alchemy";
  network: AlchemyNetwork;
  ok: boolean;
  summary: string;
  freshness: "LIVE" | "CACHED" | "UNAVAILABLE";
  solanaPrimary: "helius" | "none";
  heliusConfigured: boolean;
  multichain: ReturnType<typeof multichainStatus>;
  lane: "mainnet" | "testnet";
};

function clip(value: string, max = 1600): string {
  const text = value.replace(/\s+/g, " ").trim();
  return text ? text.slice(0, max) : "";
}

function detectEvmAddress(...parts: string[]): string | null {
  for (const part of parts) {
    const match = part.match(/0x[a-fA-F0-9]{40}/);
    if (match && isEvmAddress(match[0])) return match[0];
  }
  return null;
}

function detectUtxoAddress(...parts: string[]): string | null {
  for (const part of parts) {
    const match = part.match(/\b((?:bitcoincash:)?(?:bc1|[13qp])[a-zA-HJ-NP-Z0-9]{14,100})\b/i);
    if (match && isUtxoAddress(match[1]!)) return match[1]!;
  }
  return null;
}

/** Compact wallet + holdings note for Hera research / Alexis briefing. */
export async function buildAlchemyWalletBrief(input: {
  address?: string | null;
  question?: string;
  network?: AlchemyNetworkId;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<AlchemyChainBrief> {
  const env = input.env || process.env;
  const question = input.question?.trim() || "";
  const network = input.network || detectNetworkFromText(question);
  const def = getNetworkDef(network);
  const multi = multichainStatus(env);
  const helius = heliusConfigured(env);

  if (network === "solana-mainnet") {
    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: false,
      freshness: "UNAVAILABLE",
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary: clip(
        [
          "[Alchemy Solana secondary] Helius is disabled for now; Solana reads use the Flux/Alchemy/public RPC fallback chain.",
          multi.configured["solana-mainnet"]
            ? "ALCHEMY_SOLANA_RPC_URL is present for secondary probes only."
            : "ALCHEMY_SOLANA_RPC_URL is not configured.",
          "No Alchemy Solana balances are returned through this brief (Solana wallet reads go through the owner Solana paths).",
        ].join(" "),
      ),
    };
  }

  if (def.family === "utxo") {
    const address =
      (input.address && isUtxoAddress(input.address) ? input.address : null) ||
      detectUtxoAddress(question, input.address || "");
    if (!address) {
      const probe = await probeAlchemy(env, network, input.fetchImpl || fetch);
      return {
        at: new Date().toISOString(),
        provider: "alchemy",
        network,
        ok: probe.ok,
        freshness: probe.ok ? "LIVE" : "UNAVAILABLE",
        solanaPrimary: helius ? "helius" : "none",
        heliusConfigured: helius,
        multichain: multi,
        lane: def.lane,
        summary: clip(
          [
            `[${probe.ok ? "LIVE" : "UNAVAILABLE"}] Alchemy ${def.label} probe.`,
            `blockHeight=${probe.blockNumber ?? "n/a"}`,
            "Provide a BTC/BCH address for read-only balance checks. No signing.",
          ].join(" "),
        ),
      };
    }
    const wallet = await getUtxoWallet(
      env,
      address,
      network as "bitcoin-mainnet" | "bitcoin-cash-mainnet",
      input.fetchImpl || fetch,
    );
    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: wallet.ok,
      freshness: wallet.cached ? "CACHED" : wallet.ok ? "LIVE" : "UNAVAILABLE",
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary: clip(
        [
          `[${wallet.cached ? "CACHED" : wallet.ok ? "LIVE" : "UNAVAILABLE"}] ${def.label} wallet note.`,
          `address=${address}`,
          `balance=${wallet.balance ?? "unavailable"} ${wallet.unit}`,
          wallet.note,
          "Read-only. Paper / advisory only.",
        ].join(" "),
      ),
    };
  }

  const address =
    (input.address && isEvmAddress(input.address) ? input.address : null) ||
    detectEvmAddress(question, input.address || "");

  if (!alchemyConfigured(env) && network === "eth-mainnet") {
    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: false,
      freshness: "UNAVAILABLE",
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary:
        "Alchemy: UNAVAILABLE — set ALCHEMY_API_KEY (and network RPC URLs). Do not invent balances.",
    };
  }

  if (!address) {
    const probe = await probeAlchemy(env, network, input.fetchImpl || fetch);
    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: probe.ok,
      freshness: probe.ok ? "LIVE" : "UNAVAILABLE",
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary: clip(
        [
          `[${probe.ok ? "LIVE" : "UNAVAILABLE"}] Alchemy ${def.label} probe.`,
          `configured=${probe.configured}`,
          `reason=${probe.reason}`,
          `block=${probe.blockNumber ?? "n/a"}`,
          `lane=${def.lane}`,
          `source=${probe.source}`,
          "Provide a 0x address for balances, transfers, token metadata, or NFTs.",
          "Read-only. No transactions. Testnet data stays labeled testnet.",
        ].join(" "),
      ),
    };
  }

  try {
    const fetchImpl = input.fetchImpl || fetch;
    const portfolio = await buildAlchemyPortfolio({
      address,
      network,
      env,
      fetchImpl,
      enrichMetadataLimit: 4,
    });
    const nfts = await getNftsForOwner(env, address, network, fetchImpl).catch(() => []);
    const sample = portfolio.tokens[0];
    const route = selectChainProvider({ network, addressHint: address, env });

    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: portfolio.ok,
      freshness: portfolio.freshness,
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary: clip(
        [
          `[${portfolio.freshness}] Alchemy ${def.label} (${def.lane}) wallet note for ${address}.`,
          `primaryProvider=${route.primary}`,
          `nativeWei=${portfolio.nativeBalanceWei ?? "unavailable"}`,
          `erc20NonZero=${portfolio.tokens.length}`,
          sample?.metadata
            ? `sampleToken=${sample.metadata.symbol || "?"} (${sample.metadata.name || "unnamed"}) decimals=${sample.metadata.decimals ?? "?"}`
            : "sampleToken=unavailable",
          `recentTransfers=${portfolio.transfers.length}`,
          portfolio.transfers[0]?.hash ? `latestTx=${portfolio.transfers[0].hash}` : "latestTx=none",
          `nftsSample=${nfts.length}`,
          "Snapshot only — not advice. Solana SynScan/GoPlus remains the Solana buy screen. No signing or live trading.",
        ].join(" "),
      ),
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : "alchemy_unreachable";
    return {
      at: new Date().toISOString(),
      provider: "alchemy",
      network,
      ok: false,
      freshness: "UNAVAILABLE",
      solanaPrimary: helius ? "helius" : "none",
      heliusConfigured: helius,
      multichain: multi,
      lane: def.lane,
      summary: `Alchemy: UNAVAILABLE — ${message}. Do not invent chain data.`,
    };
  }
}

/** SynScan-adjacent EVM token metadata assist (does not replace GoPlus Solana buyGate). */
export async function alchemyEvmTokenAssist(input: {
  contractAddress: string;
  network?: AlchemyNetworkId;
  env?: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; note: string }> {
  const env = input.env || process.env;
  const network = input.network || "eth-mainnet";
  const def = getNetworkDef(network);
  if (!isEvmAddress(input.contractAddress)) {
    return { ok: false, note: "Alchemy EVM assist: invalid contract address." };
  }
  if (def.family !== "evm") {
    return {
      ok: false,
      note: "Alchemy EVM assist skipped — use SynScan/GoPlus for Solana; UTXO has no ERC metadata.",
    };
  }
  try {
    const meta = await getTokenMetadata(env, input.contractAddress, network, input.fetchImpl || fetch);
    if (!meta.ok) return { ok: false, note: "Alchemy token metadata unavailable." };
    return {
      ok: true,
      note: clip(
        [
          `[LIVE] Alchemy token metadata (${def.label}, ${def.lane}).`,
          `contract=${meta.contractAddress}`,
          `symbol=${meta.symbol || "?"}`,
          `name=${meta.name || "?"}`,
          `decimals=${meta.decimals ?? "?"}`,
          "Metadata is not a security clearance. Mainnet remains read-only.",
        ].join(" "),
      ),
    };
  } catch (err) {
    return {
      ok: false,
      note: `Alchemy token metadata failed: ${err instanceof Error ? err.message : "error"}`,
    };
  }
}

/** Connectivity snapshot for owner / integration status (no secrets). */
export async function alchemyIntegrationSnapshot(
  env: Record<string, string | undefined> = process.env,
  fetchImpl: typeof fetch = fetch,
): Promise<{
  probes: Awaited<ReturnType<typeof probeAllAlchemyNetworks>>;
  heliusPrimary: boolean;
  nativeProbeWei: string | null;
  multichain: ReturnType<typeof multichainStatus>;
  usage: ReturnType<typeof alchemyUsageSnapshot>;
}> {
  const probes = await probeAllAlchemyNetworks(env, fetchImpl, { includeTestnets: true });
  let nativeProbeWei: string | null = null;
  const eth = probes.find((p) => p.network === "eth-mainnet");
  if (eth?.ok) {
    nativeProbeWei = await getNativeBalance(
      env,
      "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045",
      "eth-mainnet",
      fetchImpl,
    ).catch(() => null);
  }
  return {
    probes,
    heliusPrimary: heliusConfigured(env),
    nativeProbeWei,
    multichain: multichainStatus(env),
    usage: alchemyUsageSnapshot(),
  };
}
