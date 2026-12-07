/**
 * Verified status of venue adapters for paper/sandbox work.
 * Never claim live operational without evidence.
 */
import { listAdapters } from "./registry.js";
import { liveLockdownSnapshot } from "../alexis/liveLockdown.js";

export type VenueVerification = {
  id: string;
  name: string;
  networks: string[];
  paperReady: boolean;
  liveReady: false;
  authModel: string;
  officialDocsHint: string;
  verification: "verified-simulate" | "scaffold-readiness" | "official-api-research";
  note: string;
};

const DOCS: Record<string, string> = {
  simulate: "Internal paper venue — no external auth",
  jupiter: "https://dev.jup.ag/",
  raydium: "https://docs.raydium.io/",
  uniswap: "https://docs.uniswap.org/",
  coinbase: "https://docs.cdp.coinbase.com/",
  kraken: "https://docs.kraken.com/",
  phantom: "https://docs.phantom.app/",
};

export function buildSandboxCatalog(
  env: Record<string, string | undefined> = process.env,
): {
  lockdown: ReturnType<typeof liveLockdownSnapshot>;
  venues: VenueVerification[];
  note: string;
} {
  const lockdown = liveLockdownSnapshot(env);
  const venues: VenueVerification[] = listAdapters().map((adapter) => {
    const id = adapter.meta.id;
    const simulate = id === "simulate";
    return {
      id,
      name: adapter.meta.name,
      networks: adapter.meta.networks,
      paperReady: simulate || id === "jupiter",
      liveReady: false,
      authModel: adapter.meta.authModel,
      officialDocsHint: DOCS[id] || "See platformResearch registry",
      verification: simulate
        ? "verified-simulate"
        : id === "jupiter"
          ? "official-api-research"
          : "scaffold-readiness",
      note: simulate
        ? "Verified for paper trading inside SyNexus. No chain broadcast."
        : "Adapter scaffold / quote research only. Live execution disabled by Olympus lockdown. Customer must complete official platform authorization before any future live phase.",
    };
  });
  return {
    lockdown,
    venues,
    note: "Alexis may guide connection UX conversationally but will not bypass platform OAuth/API key requirements. Live adapters stay disabled.",
  };
}
