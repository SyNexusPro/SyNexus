/**
 * Phantom wallet connectivity adapter — wallet connect / limited signing only.
 * Not an exchange. Never requests seed phrases. Live automation requires explicit auth.
 */
import { simulateFill } from "../simulate.js";
import type { VenueAdapter } from "../types.js";

export const phantomAdapter: VenueAdapter = {
  meta: {
    id: "phantom",
    name: "Phantom",
    kind: "read_only",
    networks: ["solana"],
    capabilities: ["simulate"],
    authModel: "wallet_sign",
    docsUrl: "https://docs.phantom.com/",
    officialApiBase: "https://docs.phantom.com/",
    authLimitation:
      "Phantom supports wallet connection and customer transaction signatures. Unrestricted private keys and seed phrases are never requested. Limited/revocable session permissions are used where Phantom supports them; otherwise each live action requires the customer's signature.",
    feeDisclosure: "Phantom does not charge SyNexus a bot fee. Solana network fees apply on signed transactions.",
    supportsLimitedWalletPermissions: true,
  },
  health: async () => ({
    adapterId: "phantom",
    status: "ok",
    checkedAt: new Date().toISOString(),
    latencyMs: null,
    detail: "Phantom is a wallet connection path via SyNexus Reown/AppKit — not a custody vault.",
    deprecatedEndpoints: [],
  }),
  discoverRoutes: async (input) => [
    {
      adapterId: "phantom",
      network: "solana",
      pairLabel: "wallet-sign",
      inAmount: input.amount,
      outAmount: null,
      feeBpsEstimate: null,
      liquidityHint: null,
      executable: false,
      note: "Use Phantom (or another listed wallet) to connect and sign. Execution routes still go through Jupiter/simulate adapters.",
    },
  ],
  simulate: async (req) => simulateFill(req, phantomAdapter.meta.feeDisclosure),
};
