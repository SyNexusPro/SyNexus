/**
 * GET /api/alchemy/wallet — Titan multi-chain Token API + history (read-only).
 * ALCHEMY_API_KEY never leaves the server. Rate-limited. No signing / live trading.
 * Used by wallet dashboard + SynScan EVM metadata assist.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ConnectHandler, type ViteDevServer } from "../viteDevServer.js";
import {
  getTokenMetadata,
  isEvmAddress,
  isUtxoAddress,
  multichainStatus,
  redactAlchemy,
} from "../../../lib/server/alchemy/client.js";
import { buildAlchemyPortfolio } from "../../../lib/server/alchemy/portfolio.js";
import { providerRoutingSnapshot, selectChainProvider } from "../../../lib/server/alchemy/providerRouter.js";
import { isAlchemyNetworkId, type AlchemyNetworkId } from "../../../lib/server/alchemy/networks.js";
import { alchemyEvmTokenAssist } from "../../../lib/server/alchemy/intelligence.js";
import { assessEvmToken } from "../../../lib/server/market/evmBuyGate.js";
import { assessSwap } from "../../../lib/server/market/buyGate.js";
import { fetchGoPlusJson } from "../../../lib/server/market/goplusClient.js";
import { fetchRugcheckReport } from "../../../lib/server/market/rugcheck.js";
import { factsFromGoPlus, factsFromRugcheck, holderReadingsDisagree } from "../../../src/lib/synscanGoPlusFacts.js";
import { noteAlchemyWebhookRequest } from "../../../lib/server/alchemy/webhooks/rateLimit.js";

type Env = Record<string, string | undefined>;

function send(
  res: { statusCode: number; setHeader: (n: string, v: string) => void; end: (b?: string) => void },
  status: number,
  body: Record<string, unknown>,
) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (status === 405) res.setHeader("Allow", "GET");
  res.end(JSON.stringify(body));
}

function clientIp(headers: Record<string, string | string[] | undefined>): string {
  const forwarded = headers["x-forwarded-for"];
  const raw = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof raw === "string") {
    const hop = raw.split(",")[0]?.trim() ?? "";
    if (hop) return hop.slice(0, 80);
  }
  return "unknown";
}

function parseQuery(url: string | undefined): {
  view: string;
  address: string;
  contract: string;
  network: AlchemyNetworkId;
} {
  const parsed = new URL(url ?? "/", "http://localhost");
  const networkRaw = parsed.searchParams.get("network")?.trim() || "eth-mainnet";
  return {
    view: parsed.searchParams.get("view")?.trim() || "portfolio",
    address: parsed.searchParams.get("address")?.trim() || "",
    contract: parsed.searchParams.get("contract")?.trim() || "",
    network: isAlchemyNetworkId(networkRaw) ? networkRaw : "eth-mainnet",
  };
}

export async function handleAlchemyWallet(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "GET") {
    send(res, 405, { error: "method_not_allowed" });
    return;
  }

  const rate = noteAlchemyWebhookRequest(`wallet:${clientIp(req.headers)}`);
  if (!rate.ok) {
    send(res, 429, { error: "rate_limited", retryAfterSec: rate.retryAfterSec });
    return;
  }

  const { view, address, contract, network } = parseQuery(req.url);

  try {
    if (view === "providers" || view === "status") {
      send(res, 200, {
        ok: true,
        ...providerRoutingSnapshot(env),
        multichain: multichainStatus(env),
        secretsExposed: false,
        liveTrading: false,
      });
      return;
    }

    if (view === "token" || view === "synscan") {
      const target = contract || address;
      if (!isEvmAddress(target)) {
        if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(target)) {
          const goplusWait = fetchGoPlusJson(
            `/solana/token_security?contract_addresses=${encodeURIComponent(target)}`,
            env,
            fetch,
          ).catch(() => ({ ok: false, authenticated: false, body: null }));
          const rugcheckWait = fetchRugcheckReport(target, env, fetch);
          const goplus = await goplusWait;
          const [security, rugcheck] = await Promise.all([
            assessSwap(target, fetch, new Date(), env, goplus),
            rugcheckWait,
          ]);
          const facts = factsFromGoPlus(target, goplus.body);
          const rugFacts = factsFromRugcheck(rugcheck.body);
          const holdersDisagree = holderReadingsDisagree(facts.topWalletPct, rugFacts.topWalletPct);
          send(res, 200, {
            ok: true,
            view: "synscan",
            network: "solana",
            product: "SynScan",
            security: {
              provider: "goplus",
              allowed: security.allowed,
              guarantee: false,
              listed: security.listed,
              reasons: security.reasons,
              note: security.note,
            },
            facts,
            rugcheckFacts: rugFacts,
            holdersDisagree,
            metadataAssist: null,
            note: `SynScan Solana GoPlus screen: ${security.note} classifiedSafe=false. No live trading.`,
            token: null,
            clearance: false,
            classifiedSafe: false,
            liveTrading: false,
          });
          return;
        }
        send(res, 400, {
          error: "contract_required",
          note: "SynScan needs a Solana mint or a 0x contract. A missing record is not a safety clearance.",
        });
        return;
      }
      const [security, assist, meta] = await Promise.all([
        assessEvmToken(target, network, fetch, env),
        alchemyEvmTokenAssist({ contractAddress: target, network, env }),
        getTokenMetadata(env, target, network).catch(() => null),
      ]);
      send(res, 200, {
        ok: true,
        view: "synscan",
        network,
        product: "SynScan",
        security: {
          provider: "goplus",
          allowed: security.allowed,
          guarantee: false,
          listed: security.listed,
          reasons: security.reasons,
          note: security.note,
        },
        metadataAssist: assist.note,
        note: `GoPlus EVM screen: ${security.note} Alchemy metadata never clears a token. ${assist.note}`,
        token: meta,
        clearance: false,
        classifiedSafe: false,
        liveTrading: false,
        provider: selectChainProvider({ network, addressHint: target, env }),
      });
      return;
    }

    if (!address) {
      send(res, 400, { error: "address_required" });
      return;
    }
    if (network === "solana-mainnet") {
      send(res, 400, {
        error: "solana_use_helius",
        note: "Helius is disabled for now. This endpoint is Alchemy EVM/UTXO Token API; Solana is not served here.",
      });
      return;
    }
    if (
      !isEvmAddress(address) &&
      !(network === "bitcoin-mainnet" || network === "bitcoin-cash-mainnet") &&
      !isUtxoAddress(address)
    ) {
      send(res, 400, { error: "invalid_address" });
      return;
    }

    const portfolio = await buildAlchemyPortfolio({ address, network, env });
    send(res, portfolio.ok ? 200 : 503, {
      ok: portfolio.ok,
      address: portfolio.address,
      network: portfolio.network,
      nativeBalanceWei: portfolio.nativeBalanceWei,
      tokens: portfolio.tokens.slice(0, 40),
      transfers: portfolio.transfers.slice(0, 20),
      cached: portfolio.cached,
      freshness: portfolio.freshness,
      provider: portfolio.provider,
      note: portfolio.note,
      liveTrading: false,
      noncustodial: true,
      secretsExposed: false,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "alchemy_unreachable";
    send(res, 503, { error: redactAlchemy(message, env), liveTrading: false });
  }
}

export function configureAlchemyWalletApi(server: ViteDevServer, env: Env) {
  const middleware: ConnectHandler = async (req, res, next) => {
    if (req.method !== "GET") {
      next();
      return;
    }
    await handleAlchemyWallet(req, res, env);
  };
  useApiRoute(server, "/api/alchemy/wallet", middleware);
}

type ServerlessRequest = NodeJS.ReadableStream & {
  method?: string;
  headers: Record<string, string | string[] | undefined>;
  url?: string;
};

type ServerlessResponse = {
  statusCode?: number;
  setHeader(name: string, value: string): void;
  end(body?: string): void;
};

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleAlchemyWallet(
    req as unknown as IncomingMessage,
    res as unknown as ServerResponse,
    process.env,
  );
}
