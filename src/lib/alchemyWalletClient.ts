/**
 * Browser client for Titan Alchemy wallet/SynScan assist.
 * Never sends or stores ALCHEMY_API_KEY — server proxy only.
 */

export type AlchemyWalletNetwork =
  | "eth-mainnet"
  | "base-mainnet"
  | "polygon-mainnet"
  | "bnb-mainnet"
  | "avalanche-mainnet"
  | "arbitrum-mainnet"
  | "eth-sepolia"
  | "base-sepolia"
  | "bitcoin-mainnet"
  | "bitcoin-cash-mainnet";

export type AlchemyPortfolioResponse = {
  ok: boolean;
  address?: string;
  network?: string;
  nativeBalanceWei?: string | null;
  tokens?: Array<{
    contractAddress: string;
    tokenBalance: string | null;
    metadata: { name: string | null; symbol: string | null; decimals: number | null; logo: string | null } | null;
  }>;
  transfers?: Array<{
    hash: string | null;
    from: string | null;
    to: string | null;
    value: number | null;
    asset: string | null;
    category: string | null;
  }>;
  freshness?: string;
  note?: string;
  error?: string;
  liveTrading?: boolean;
  secretsExposed?: boolean;
};

export type AlchemySynScanResponse = {
  ok: boolean;
  note?: string;
  facts?: import("./synscanGoPlusFacts").SynScanProviderFacts;
  rugcheckFacts?: import("./synscanGoPlusFacts").SynScanProviderFacts;
  holdersDisagree?: boolean;
  security?: {
    provider: string;
    allowed: boolean;
    guarantee: false;
    listed: boolean | null;
    reasons: string[];
    note: string;
  };
  metadataAssist?: string;
  token?: {
    ok: boolean;
    contractAddress: string;
    name: string | null;
    symbol: string | null;
    decimals: number | null;
    logo: string | null;
  } | null;
  clearance?: boolean;
  classifiedSafe?: boolean;
  liveTrading?: boolean;
  error?: string;
};

export const ALCHEMY_WALLET_NETWORKS: { id: AlchemyWalletNetwork; label: string }[] = [
  { id: "eth-mainnet", label: "Ethereum" },
  { id: "base-mainnet", label: "Base" },
  { id: "polygon-mainnet", label: "Polygon" },
  { id: "arbitrum-mainnet", label: "Arbitrum" },
  { id: "avalanche-mainnet", label: "Avalanche" },
  { id: "bnb-mainnet", label: "BNB" },
  { id: "eth-sepolia", label: "ETH Sepolia" },
  { id: "base-sepolia", label: "Base Sepolia" },
];

export async function fetchAlchemyPortfolio(input: {
  address: string;
  network: AlchemyWalletNetwork;
  signal?: AbortSignal;
}): Promise<AlchemyPortfolioResponse> {
  const params = new URLSearchParams({
    view: "portfolio",
    address: input.address.trim(),
    network: input.network,
  });
  const res = await fetch(`/api/alchemy/wallet?${params}`, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: input.signal ?? AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as AlchemyPortfolioResponse | null;
  if (!body) return { ok: false, error: "invalid_response" };
  return body;
}

export async function fetchAlchemySynScanAssist(input: {
  contract: string;
  network?: AlchemyWalletNetwork;
  signal?: AbortSignal;
}): Promise<AlchemySynScanResponse> {
  const params = new URLSearchParams({
    view: "synscan",
    contract: input.contract.trim(),
    network: input.network || "eth-mainnet",
  });
  const res = await fetch(`/api/alchemy/wallet?${params}`, {
    method: "GET",
    headers: { accept: "application/json" },
    signal: input.signal ?? AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => null)) as AlchemySynScanResponse | null;
  if (!body) return { ok: false, error: "invalid_response" };
  return body;
}

export function looksLikeEvmAddress(value: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(value.trim());
}

export async function syncMemberWalletMonitor(input: {
  action: "connect" | "disconnect";
  address: string;
  accessToken: string | null | undefined;
  network?: string;
}): Promise<{ ok: boolean; note?: string; error?: string }> {
  if (!input.accessToken) {
    return { ok: false, error: "authentication_required" };
  }
  const res = await fetch("/api/alchemy/member-monitor", {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${input.accessToken}`,
    },
    body: JSON.stringify({
      action: input.action,
      address: input.address,
      network: input.network,
    }),
    signal: AbortSignal.timeout(20_000),
  });
  const body = (await res.json().catch(() => null)) as {
    ok?: boolean;
    note?: string;
    error?: string;
  } | null;
  if (!body) return { ok: false, error: "invalid_response" };
  return { ok: Boolean(body.ok), note: body.note, error: body.error };
}
