/**
 * Adapter registry + venue comparison for Alexis / Hera.
 */
import { coinbaseAdapter } from "./adapters/coinbase.js";
import { jupiterAdapter } from "./adapters/jupiter.js";
import { krakenAdapter } from "./adapters/kraken.js";
import { phantomAdapter } from "./adapters/phantom.js";
import { raydiumAdapter } from "./adapters/raydium.js";
import { simulateVenueAdapter } from "./adapters/simulateVenue.js";
import { uniswapAdapter } from "./adapters/uniswap.js";
import {
  gatewayLiveBlockedReason,
  gatewayLiveEnabled,
  gatewayLiveExecutionPermitted,
  listGatewaySecretPresence,
} from "./credentials.js";
import { isVenueArmed, listArmedVenues, listProposals } from "./ownerArm.js";
import { listPlatformResearch } from "./platformResearch.js";
import type { RouteOption, VenueAdapter, VenueAdapterMeta, VenueHealth } from "./types.js";

const ADAPTERS: VenueAdapter[] = [
  simulateVenueAdapter,
  jupiterAdapter,
  raydiumAdapter,
  uniswapAdapter,
  coinbaseAdapter,
  krakenAdapter,
  phantomAdapter,
];

export function listAdapters(): VenueAdapter[] {
  return ADAPTERS;
}

export function getAdapter(id: string): VenueAdapter | null {
  return ADAPTERS.find((a) => a.meta.id === id) ?? null;
}

export function listAdapterCatalog(): Array<
  VenueAdapterMeta & { armed: boolean; livePossible: boolean }
> {
  return ADAPTERS.map((a) => ({
    ...a.meta,
    armed: isVenueArmed(a.meta.id),
    livePossible: false, // live stays off unless env + arm + auth — exposed separately
  }));
}

export async function probeAllHealth(
  env: Record<string, string | undefined>,
): Promise<VenueHealth[]> {
  const rows = await Promise.all(
    ADAPTERS.map(async (adapter) => {
      const health = await adapter.health(env);
      if (!isVenueArmed(adapter.meta.id) && adapter.meta.id !== "simulate" && health.status === "ok") {
        return { ...health, status: "unarmed" as const, detail: `${health.detail} (live unarmed).` };
      }
      return health;
    }),
  );
  return rows;
}

export async function compareVenues(
  input: { inputMint: string; outputMint: string; amount: string; preferredVenues?: string[] },
  env: Record<string, string | undefined>,
): Promise<{ routes: RouteOption[]; preferred: string[]; note: string }> {
  const preferred = input.preferredVenues?.length
    ? input.preferredVenues
    : ["jupiter", "simulate"];
  const targets = ADAPTERS.filter(
    (a) => preferred.includes(a.meta.id) || a.meta.id === "simulate" || a.meta.id === "jupiter",
  );
  const nested = await Promise.all(targets.map((a) => a.discoverRoutes(input, env)));
  const routes = nested.flat();
  return {
    routes,
    preferred,
    note: "Alexis may compare these routes inside authorized settings. Simulation is default; live execution requires separate gates.",
  };
}

export function gatewayStatusSnapshot(env: Record<string, string | undefined>) {
  const envRequested = gatewayLiveEnabled(env);
  const livePermitted = gatewayLiveExecutionPermitted(env);
  return {
    name: "Titan AI Trading Gateway",
    alsoKnownAs: "Alexis Universal Trading Gateway",
    includedWithPantheon: true,
    pantheonPriceUsd: 20,
    separateBotSubscription: false,
    /** Effective execution permission — always false under Olympus hard-off. */
    liveEnabled: livePermitted,
    /** Raw env request bit (informational only; does not authorize fills). */
    liveEnvRequested: envRequested,
    simulationOnly: true as const,
    liveBlockedReason: gatewayLiveBlockedReason(env),
    armedVenues: listArmedVenues(),
    proposals: listProposals().slice(0, 20),
    secrets: listGatewaySecretPresence(env),
    platformResearch: listPlatformResearch(),
    custody: {
      storesSeeds: false,
      storesPrivateKeys: false,
      walletConnectIsNotTradeAuth: true,
    },
    feeDisclosure:
      "Pantheon ($20/mo) includes Alexis and this gateway. Blockchain network fees and third-party venue/exchange fees still apply and are disclosed per adapter. Live execution is hard-off; paper/simulate only.",
  };
}

/** Official docs index Hera/Alexis can read for discovery. */
export function listOfficialApiDocs(): Array<{
  adapterId: string;
  name: string;
  docsUrl: string;
  officialApiBase: string;
  authModel: string;
  authLimitation: string | null;
}> {
  return ADAPTERS.map((a) => ({
    adapterId: a.meta.id,
    name: a.meta.name,
    docsUrl: a.meta.docsUrl,
    officialApiBase: a.meta.officialApiBase,
    authModel: a.meta.authModel,
    authLimitation: a.meta.authLimitation,
  }));
}
