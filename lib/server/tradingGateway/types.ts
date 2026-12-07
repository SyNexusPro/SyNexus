/**
 * Titan AI Trading Gateway — shared adapter contracts.
 * Live execution stays owner-armed + env-gated; simulate is the default path.
 */

export type TradingNetwork =
  | "solana"
  | "ethereum"
  | "base"
  | "arbitrum"
  | "bsc"
  | "polygon"
  | "cex";

export type AuthModel =
  | "none_public"
  | "wallet_sign"
  | "platform_oauth"
  | "member_api_key_required"
  | "platform_server_key";

export type ExecutionCapability = "prices" | "quote" | "simulate" | "execute";

export type VenueKind = "dex_aggregator" | "amm" | "cex" | "read_only";

export type AdapterHealthStatus = "ok" | "degraded" | "down" | "deprecated" | "unarmed";

export type VenueAdapterMeta = {
  id: string;
  name: string;
  kind: VenueKind;
  networks: TradingNetwork[];
  capabilities: ExecutionCapability[];
  authModel: AuthModel;
  docsUrl: string;
  officialApiBase: string;
  /** Plain-language limit when OAuth / delegated auth is unavailable. */
  authLimitation: string | null;
  feeDisclosure: string;
  supportsLimitedWalletPermissions: boolean;
};

export type VenueHealth = {
  adapterId: string;
  status: AdapterHealthStatus;
  checkedAt: string;
  latencyMs: number | null;
  detail: string;
  deprecatedEndpoints: string[];
};

export type RouteOption = {
  adapterId: string;
  network: TradingNetwork;
  pairLabel: string;
  inAmount: string;
  outAmount: string | null;
  feeBpsEstimate: number | null;
  liquidityHint: string | null;
  executable: boolean;
  note: string;
};

export type SimulateRequest = {
  userId: string;
  adapterId: string;
  side: "buy" | "sell";
  inputMint: string;
  outputMint: string;
  amount: string;
  network?: TradingNetwork;
};

export type SimulateResult = {
  ok: boolean;
  simulated: true;
  fillId: string;
  adapterId: string;
  estimatedOut: string | null;
  feeDisclosure: string;
  note: string;
  blockedReason: string | null;
};

export type IntegrationProposal = {
  id: string;
  adapterId: string;
  title: string;
  reason: string;
  proposedChange: string;
  testResult: "pending" | "passed" | "failed";
  testDetail: string;
  status: "draft" | "awaiting_owner" | "approved" | "rejected" | "deployed";
  createdAt: string;
  decidedAt: string | null;
  decidedBy: string | null;
};

export type MemberTradingAuth = {
  userId: string;
  walletAddress: string | null;
  /** Connecting a wallet alone is never enough — this must be true. */
  tradingAuthorized: boolean;
  authorizedAt: string | null;
  expiresAt: string | null;
  preferences: {
    preferredVenues: string[];
    maxSlippageBps: number;
    dailyLossLimitSol: number;
    maxTradeSol: number;
  };
  emergencyStop: boolean;
};

export type GatewaySecretPresence = {
  key: string;
  present: boolean;
  /** Never include the secret value. */
  purpose: string;
};

export type VenueAdapter = {
  meta: VenueAdapterMeta;
  health: (env: Record<string, string | undefined>) => Promise<VenueHealth>;
  discoverRoutes: (
    input: { inputMint: string; outputMint: string; amount: string },
    env: Record<string, string | undefined>,
  ) => Promise<RouteOption[]>;
  simulate: (req: SimulateRequest, env: Record<string, string | undefined>) => Promise<SimulateResult>;
};
