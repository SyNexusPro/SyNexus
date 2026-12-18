import type { IncomingMessage, ServerResponse } from "node:http";
import { ownerFromAccessToken } from "../../../lib/server/ownerSession.js";
import {
  getAssetTransfers,
  getNftsForOwner,
  getTokenBalances,
  getTokenMetadata,
  getUtxoWallet,
  isEvmAddress,
  isUtxoAddress,
  multichainStatus,
  probeAlchemy,
  redactAlchemy,
  alchemyUsageSnapshot,
} from "../../../lib/server/alchemy/client.js";
import { alchemyIntegrationSnapshot } from "../../../lib/server/alchemy/intelligence.js";
import { isAlchemyNetworkId, type AlchemyNetworkId } from "../../../lib/server/alchemy/networks.js";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";

type Env = Record<string, string | undefined>;

function bearerFrom(authorization: string | string[] | undefined): string | null {
  const raw = Array.isArray(authorization) ? authorization[0] : authorization;
  if (!raw) return null;
  const match = raw.match(/^Bearer\s+(\S+)/i);
  return match?.[1]?.trim() || null;
}

function queryFrom(url: string | undefined): {
  view: string;
  address: string;
  contract: string;
  network: AlchemyNetworkId;
} {
  const parsed = new URL(url ?? "/", "http://localhost");
  const networkRaw = parsed.searchParams.get("network")?.trim() || "eth-mainnet";
  const network: AlchemyNetworkId = isAlchemyNetworkId(networkRaw) ? networkRaw : "eth-mainnet";
  return {
    view: parsed.searchParams.get("view")?.trim() || "status",
    address: parsed.searchParams.get("address")?.trim() || "",
    contract: parsed.searchParams.get("contract")?.trim() || "",
    network,
  };
}

export async function handleOwnerAlchemy(
  authorization: string | string[] | undefined,
  url: string | undefined,
  env: Env,
): Promise<{ statusCode: number; body: Record<string, unknown> }> {
  const token = bearerFrom(authorization);
  if (!token) return { statusCode: 401, body: { error: "Sign in with the owner account." } };
  const owner = await ownerFromAccessToken(token, env);
  if (!owner.ok) return { statusCode: owner.status, body: { error: owner.error } };

  const { view, address, contract, network } = queryFrom(url);
  try {
    if (view === "status") {
      const snap = await alchemyIntegrationSnapshot(env);
      return {
        statusCode: 200,
        body: {
          ok: snap.probes.some((p) => p.network === "eth-mainnet" && p.ok),
          probes: snap.probes.map((p) => ({
            network: p.network,
            configured: p.configured,
            ok: p.ok,
            reason: p.reason,
            blockNumber: p.blockNumber,
            family: p.family,
            lane: p.lane,
            source: p.source,
            failoverUsed: p.failoverUsed,
          })),
          heliusPrimary: snap.heliusPrimary,
          nativeProbePresent: snap.nativeProbeWei != null,
          multichain: snap.multichain,
          usage: snap.usage,
          optimism: "excluded",
          features: [
            "multi_evm",
            "utxo_btc_bch",
            "solana_secondary",
            "testnet_isolated",
            "cache_rate_limit_failover_usage",
            "token_api_portfolio",
            "provider_router",
            "address_activity_webhooks",
            "synscan_evm_metadata_assist",
            "wallet_dashboard_proxy",
          ],
          note: "Read-only. Helius is disabled for now; Solana reads use fallback RPCs. Secrets are never returned. No live trading.",
        },
      };
    }
    if (view === "wallet" || view === "transfers" || view === "nfts") {
      if (network === "solana-mainnet") {
        return {
          statusCode: 400,
          body: { error: "Solana wallet reads are not served by this Alchemy route. Helius is disabled for now; Alchemy Solana is fallback only." },
        };
      }
      if (network === "bitcoin-mainnet" || network === "bitcoin-cash-mainnet") {
        if (!isUtxoAddress(address)) {
          return { statusCode: 400, body: { error: "A valid BTC/BCH address is required." } };
        }
        if (view !== "wallet") {
          return { statusCode: 400, body: { error: "UTXO networks support view=wallet only in this pass." } };
        }
        const wallet = await getUtxoWallet(env, address, network);
        return { statusCode: 200, body: { ok: wallet.ok, wallet } };
      }
      if (!isEvmAddress(address)) return { statusCode: 400, body: { error: "A valid 0x address is required." } };
      if (view === "wallet") {
        const wallet = await getTokenBalances(env, address, network);
        return {
          statusCode: 200,
          body: {
            ok: wallet.ok,
            address: wallet.address,
            network: wallet.network,
            nativeBalanceWei: wallet.nativeBalanceWei,
            tokenCount: wallet.tokens.length,
            tokens: wallet.tokens.slice(0, 40),
            cached: wallet.cached,
          },
        };
      }
      if (view === "transfers") {
        const transfers = await getAssetTransfers(env, address, network);
        return { statusCode: 200, body: { ok: true, transfers } };
      }
      const nfts = await getNftsForOwner(env, address, network);
      return { statusCode: 200, body: { ok: true, nfts } };
    }
    if (view === "token") {
      if (!isEvmAddress(contract)) return { statusCode: 400, body: { error: "A valid contract address is required." } };
      const meta = await getTokenMetadata(env, contract, network);
      return { statusCode: 200, body: { ok: meta.ok, token: meta } };
    }
    if (view === "probe") {
      const probe = await probeAlchemy(env, network);
      return { statusCode: 200, body: { ok: probe.ok, probe, usage: alchemyUsageSnapshot() } };
    }
    if (view === "usage") {
      return { statusCode: 200, body: { ok: true, usage: alchemyUsageSnapshot(), multichain: multichainStatus(env) } };
    }
    return { statusCode: 400, body: { error: "Unknown view." } };
  } catch (err) {
    const message = err instanceof Error ? err.message : "alchemy_unreachable";
    return { statusCode: 503, body: { error: redactAlchemy(message, env) } };
  }
}

function send(
  res: { statusCode: number; setHeader: (name: string, value: string) => void; end: (body: string) => void },
  result: { statusCode: number; body: Record<string, unknown> },
) {
  res.statusCode = result.statusCode;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify(result.body));
}

export function configureOwnerAlchemyApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "GET") {
      next();
      return;
    }
    const result = await handleOwnerAlchemy(req.headers.authorization, req.url, env);
    send(res, result);
  };
  useApiRoute(server, "/api/owner/alchemy", middleware);
}

type ServerlessRequest = {
  method?: string;
  url?: string;
  headers?: { authorization?: string | string[] };
};

type ServerlessResponse = {
  status?(statusCode: number): ServerlessResponse;
  json?(body: unknown): void;
  statusCode?: number;
  setHeader?(name: string, value: string): void;
  end?(body?: string): void;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  if (req.method !== "GET") {
    if (typeof res.status === "function") {
      res.status(405).json?.({ error: "Method not allowed" });
      return;
    }
    res.statusCode = 405;
    res.setHeader?.("Content-Type", "application/json");
    res.end?.(JSON.stringify({ error: "Method not allowed" }));
    return;
  }
  const result = await handleOwnerAlchemy(req.headers?.authorization, req.url, process.env);
  if (typeof res.status === "function") {
    res.status(result.statusCode).json?.(result.body);
    return;
  }
  res.statusCode = result.statusCode;
  res.setHeader?.("Content-Type", "application/json");
  res.end?.(JSON.stringify(result.body));
}
