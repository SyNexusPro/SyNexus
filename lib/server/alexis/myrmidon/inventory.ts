/**
 * Read-only mirror of the existing Alexus 100-specialist corps roster.
 * Source of truth remains vendor/alexus-engine (~/Alexus) src/corps/divisions.ts.
 * Do not invent agents. Do not rewrite engine files from here.
 */

export type CorpsDivisionId = "D01" | "D02" | "D03" | "D04" | "D05" | "D06" | "D07" | "D08" | "D09" | "D10";

export type MyrmidonDivision =
  | "Recon"
  | "Sentinel"
  | "Vanguard"
  | "Oracle"
  | "Aegis"
  | "Spartan"
  | "Hermes"
  | "Athena";

export type CorpsDivisionMeta = {
  id: CorpsDivisionId;
  name: string;
  mission: string;
  reuse: string;
  myrmidon: MyrmidonDivision;
};

/** Existing 10 corps divisions mapped into The Myrmidon Legion (additive labels only). */
export const CORPS_DIVISIONS: CorpsDivisionMeta[] = [
  {
    id: "D01",
    name: "Discovery",
    mission: "Find Solana trader wallets without inventing stats",
    reuse: "src/elite/roster.ts",
    myrmidon: "Recon",
  },
  {
    id: "D02",
    name: "Tape",
    mission: "Read confirmed copy-wallet swaps as fast as RPC allows",
    reuse: "src/elite/tape.ts",
    myrmidon: "Recon",
  },
  {
    id: "D03",
    name: "Quality",
    mission: "Qualify wallets only from published realized stats",
    reuse: "src/elite/qualify.ts",
    myrmidon: "Oracle",
  },
  {
    id: "D04",
    name: "Security",
    mission: "Veto honeypots, mint/freeze, rugs, concentration",
    reuse: "tokenSecurity / RugCheck / GoPlus",
    myrmidon: "Sentinel",
  },
  {
    id: "D05",
    name: "Liquidity",
    mission: "Measure pool depth, impact, and sell-route existence",
    reuse: "Jupiter quote + DexScreener",
    myrmidon: "Sentinel",
  },
  {
    id: "D06",
    name: "Execution",
    mission: "Alexis-only Jupiter submits after every gate",
    reuse: "src/engine.ts TradeExecutor",
    myrmidon: "Vanguard",
  },
  {
    id: "D07",
    name: "Capital",
    mission: "Reserve SOL so exposure never exceeds the owner cap",
    reuse: "src/corps/capital.ts",
    myrmidon: "Aegis",
  },
  {
    id: "D08",
    name: "Exits",
    mission: "Copy sells and protective stops on held inventory only",
    reuse: "managePositions / copy sells",
    myrmidon: "Spartan",
  },
  {
    id: "D09",
    name: "Audit",
    mission: "Record rejects, sim fills, and after-fee PnL honestly",
    reuse: "outcomes + journal",
    myrmidon: "Athena",
  },
  {
    id: "D10",
    name: "Command",
    mission: "Report to Hera; Hera does not place orders",
    reuse: "src/intel/heraReporter.ts",
    myrmidon: "Hermes",
  },
];

/** Exact role titles from src/corps/divisions.ts — preserved verbatim. */
export const CORPS_ROLES: Record<CorpsDivisionId, string[]> = {
  D01: [
    "Lead — schedule roster refresh",
    "Smart-money feed reader",
    "KOL feed reader",
    "Maker extractor",
    "300-wallet cap enforcer",
    "Duplicate-address merger",
    "Insider-pattern flagger",
    "Coordinated-wallet flagger",
    "Persist roster.json",
    "Publish monitored count",
  ],
  D02: [
    "Lead — RPC poller",
    "Signature bootstrap (no backfill buys)",
    "Parsed-swap decoder",
    "Stale-event dropper",
    "Duplicate-signature filter",
    "Buy-event packer",
    "Sell-event packer",
    "Multi-wallet overlap scorer",
    "Seen-set persistence",
    "Tape health reporter",
  ],
  D03: [
    "Lead — qualify gate",
    "Realized-PnL checker",
    "Win-rate checker",
    "Sample-size checker",
    "Fee-adjusted return reader",
    "Drawdown / losing-style reject",
    "High-frequency wash reject",
    "Rug-rate reject",
    "Copy-score floor (55)",
    "Operator COPY_WALLETS keeper",
  ],
  D04: [
    "Lead — hard security veto",
    "Honeypot / blocked-sell",
    "Mint authority",
    "Freeze authority",
    "Rug ratio",
    "Top-10 concentration",
    "Deployer history",
    "Transfer-hook / restrictions",
    "Bundler / insider unknown fail-closed on live",
    "Never-bypass-on-KOL-buy",
  ],
  D05: [
    "Lead — market structure",
    "Liquidity USD floor",
    "Liquidity-pull risk",
    "Buy impact",
    "Sell-route quote",
    "Round-trip cost",
    "Priority-fee budget",
    "Slippage ceiling",
    "Dead-pool reject",
    "Price freshness",
  ],
  D06: [
    "Lead — Alexis execution",
    "Proposal builder",
    "Jupiter route picker",
    "Min-size live validator",
    "Simulation booker",
    "Duplicate-mint blocker",
    "One-order / pause respect",
    "Submit only if armed",
    "Record tx / failure",
    "No agent override of vetoes",
  ],
  D07: [
    "Lead — capital desk",
    "Spendable SOL (minus fee reserve)",
    "Open-position notional",
    "Pending-order reserve",
    "10% owner ceiling",
    "50% hard ceiling",
    "45% alert",
    "Atomic reservation lock",
    "Reject over-cap buys",
    "No leverage / no foreign wallets",
  ],
  D08: [
    "Lead — inventory protection",
    "Copy-sell when held",
    "Stop loss",
    "Take profit",
    "Trailing / break-even",
    "Time-limit exit",
    "Emergency flatten on kill",
    "Ignore sells of tokens not held",
    "Fee-aware PnL",
    "Do not send funds to followed wallets",
  ],
  D09: [
    "Lead — truth book",
    "Sim-fill log",
    "Live-fill log",
    "Reject reasons",
    "Threat log",
    "After-fee realized PnL",
    "No fabricated wins",
    "Journal 200-trade size cap",
    "Session 3% drawdown",
    "Dashboard numbers",
  ],
  D10: [
    "Lead — Hera liaison",
    "Heartbeat publisher",
    "Owner dashboard",
    "Private Hera snapshot",
    "Hera intel approve/veto only — never place orders",
    "Division health roll-up",
    "Copy-signal summary",
    "Capital utilization summary",
    "Recommended improvements (from data only)",
    "Emergency-stop status",
  ],
};

export type MyrmidonAgent = {
  id: string;
  corpsDivisionId: CorpsDivisionId;
  corpsDivision: string;
  myrmidonDivision: MyrmidonDivision;
  assignment: string;
  reuse: string;
  reportsTo: "alexis" | "hera";
  maySubmitOrders: boolean;
};

export function buildMyrmidonRoster(): MyrmidonAgent[] {
  return CORPS_DIVISIONS.flatMap((div) =>
    (CORPS_ROLES[div.id] ?? []).map((title, index) => ({
      id: `${div.id}-W${String(index + 1).padStart(2, "0")}`,
      corpsDivisionId: div.id,
      corpsDivision: div.name,
      myrmidonDivision: div.myrmidon,
      assignment: title,
      reuse: div.reuse,
      reportsTo: div.id === "D10" ? ("hera" as const) : ("alexis" as const),
      // Only Alexis/Vanguard execution path may submit — specialists advise/veto only.
      maySubmitOrders: false,
    })),
  );
}

export function myrmidonCounts() {
  const agents = buildMyrmidonRoster();
  const byDivision = CORPS_DIVISIONS.reduce(
    (acc, d) => {
      acc[d.myrmidon] = (acc[d.myrmidon] || 0) + (CORPS_ROLES[d.id]?.length || 0);
      return acc;
    },
    {} as Record<string, number>,
  );
  return {
    legion: "The Myrmidon Legion",
    commander: "Alexis",
    titanLead: "Hera",
    corpsDivisions: CORPS_DIVISIONS.length,
    agents: agents.length,
    byMyrmidonDivision: byDivision,
    source: "vendor/alexus-engine/src/corps/divisions.ts",
    note: "100 tracked specialist roles on one Alexis cycle — not 100 separate bots. Existing agents mapped, not replaced.",
  };
}
