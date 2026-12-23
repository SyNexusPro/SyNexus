/**
 * SyNexus Recon (Discovery + Tape) — pure, measurable jobs for D01/D02.
 * No invented wallet stats. No live copy. RPC/network IO stays outside these helpers
 * so drills can verify behavior with supplied evidence only.
 */

export const ROSTER_CAP = 300;
export const STALE_EVENT_MS = 15 * 60 * 1000;
export const SEEN_KEEP = 80;
export const ROSTER_REFRESH_MS = 30 * 60 * 1000;

export type ReconSource = "smart-money" | "kol" | "maker" | "operator" | "stats";

export type ReconWallet = {
  wallet: string;
  source: ReconSource;
  /** Published fields only — never guessed. */
  realizedProfit?: number;
  winrate?: number;
  buyCount?: number;
  sellCount?: number;
  reasons: string[];
  updatedAt: string;
  /** Soft flags; Challenger still owns hard vetoes. */
  insiderSuspect?: boolean;
  coordinatedSuspect?: boolean;
};

export type ReconRoster = {
  updatedAt: string;
  wallets: ReconWallet[];
  nextRefreshAt: string;
};

export type TapeEvent = {
  wallet: string;
  signature: string;
  mint: string;
  side: "buy" | "sell";
  observedAtMs: number;
  blockTimeMs?: number;
};

export type SeenMap = Record<string, string[]>;

export type TapeHealth = {
  walletsWatched: number;
  eventsAccepted: number;
  staleDropped: number;
  duplicatesDropped: number;
  buysPacked: number;
  sellsPacked: number;
  lastError: string | null;
};

function normalizeWallet(wallet: string): string {
  return wallet.trim();
}

/** D01-W06 — merge duplicate addresses case-sensitively after trim. */
export function mergeDuplicateAddresses(wallets: readonly ReconWallet[]): ReconWallet[] {
  const byKey = new Map<string, ReconWallet>();
  for (const row of wallets) {
    const key = normalizeWallet(row.wallet);
    if (!key) continue;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...row, wallet: key });
      continue;
    }
    byKey.set(key, {
      ...prev,
      ...row,
      wallet: key,
      reasons: [...new Set([...prev.reasons, ...row.reasons, "Merged duplicate address"])],
      insiderSuspect: prev.insiderSuspect || row.insiderSuspect,
      coordinatedSuspect: prev.coordinatedSuspect || row.coordinatedSuspect,
      updatedAt: row.updatedAt > prev.updatedAt ? row.updatedAt : prev.updatedAt,
    });
  }
  return [...byKey.values()];
}

/** D01-W05 — hard 300-wallet cap; keep newest first. */
export function enforceWalletCap(wallets: readonly ReconWallet[], cap = ROSTER_CAP): ReconWallet[] {
  return [...wallets]
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    .slice(0, Math.max(0, cap));
}

/** D01-W07 — flag wallets that buy the same mint within seconds of creation-like patterns (supplied evidence only). */
export function flagInsiderPatterns(
  wallets: readonly ReconWallet[],
  evidence: readonly { wallet: string; mintAgeSec: number; firstBuyDelaySec: number }[],
): ReconWallet[] {
  const bad = new Set(
    evidence.filter((e) => e.mintAgeSec <= 60 && e.firstBuyDelaySec <= 5).map((e) => normalizeWallet(e.wallet)),
  );
  return wallets.map((w) =>
    bad.has(normalizeWallet(w.wallet))
      ? { ...w, insiderSuspect: true, reasons: [...w.reasons, "Insider-pattern: first buy within 5s of mint age ≤60s"] }
      : w,
  );
}

/** D01-W08 — wallets that share identical buy sets in a short window. */
export function flagCoordinatedWallets(
  wallets: readonly ReconWallet[],
  buys: readonly { wallet: string; mint: string; tMs: number }[],
  windowMs = 60_000,
): ReconWallet[] {
  const byMint = new Map<string, { wallet: string; tMs: number }[]>();
  for (const b of buys) {
    const list = byMint.get(b.mint) ?? [];
    list.push({ wallet: normalizeWallet(b.wallet), tMs: b.tMs });
    byMint.set(b.mint, list);
  }
  const flagged = new Set<string>();
  for (const rows of byMint.values()) {
    const sorted = [...rows].sort((a, b) => a.tMs - b.tMs);
    for (let i = 0; i < sorted.length; i += 1) {
      for (let j = i + 1; j < sorted.length; j += 1) {
        if (sorted[j]!.tMs - sorted[i]!.tMs > windowMs) break;
        if (sorted[i]!.wallet !== sorted[j]!.wallet) {
          flagged.add(sorted[i]!.wallet);
          flagged.add(sorted[j]!.wallet);
        }
      }
    }
  }
  return wallets.map((w) =>
    flagged.has(normalizeWallet(w.wallet))
      ? { ...w, coordinatedSuspect: true, reasons: [...w.reasons, "Coordinated-wallet: overlapping buys inside 60s"] }
      : w,
  );
}

/** D01-W02 / D01-W03 / D01-W04 — read only wallets tagged with the requested source; never invent stats. */
export function readFeed(roster: ReconRoster, source: ReconSource): ReconWallet[] {
  return roster.wallets.filter((w) => w.source === source && Boolean(w.wallet));
}

/** D01-W01 — schedule the next roster refresh. */
export function scheduleRosterRefresh(nowMs = Date.now(), everyMs = ROSTER_REFRESH_MS): string {
  return new Date(nowMs + everyMs).toISOString();
}

/** D01-W09 / D01-W10 — persist and publish monitored count (in-memory for drills; file optional). */
let memoryRoster: ReconRoster = { updatedAt: new Date(0).toISOString(), wallets: [], nextRefreshAt: new Date(0).toISOString() };

export function resetReconForTests() {
  memoryRoster = { updatedAt: new Date(0).toISOString(), wallets: [], nextRefreshAt: new Date(0).toISOString() };
  memorySeen = {};
  memoryHealth = emptyTapeHealth();
}

export function persistRoster(roster: ReconRoster): ReconRoster {
  const wallets = enforceWalletCap(mergeDuplicateAddresses(roster.wallets));
  memoryRoster = {
    ...roster,
    wallets,
    updatedAt: new Date().toISOString(),
    nextRefreshAt: roster.nextRefreshAt || scheduleRosterRefresh(),
  };
  return memoryRoster;
}

export function loadRoster(): ReconRoster {
  return memoryRoster;
}

export function publishMonitoredCount(roster: ReconRoster = memoryRoster): { monitored: number; capped: boolean } {
  return { monitored: roster.wallets.length, capped: roster.wallets.length >= ROSTER_CAP };
}

function emptyTapeHealth(): TapeHealth {
  return { walletsWatched: 0, eventsAccepted: 0, staleDropped: 0, duplicatesDropped: 0, buysPacked: 0, sellsPacked: 0, lastError: null };
}

let memorySeen: SeenMap = {};
let memoryHealth: TapeHealth = emptyTapeHealth();

/** D02-W02 — bootstrap marks signatures seen and returns zero copyable buys. */
export function bootstrapSignatures(wallet: string, signatures: readonly string[]): { seen: string[]; copyableBuys: number } {
  const key = normalizeWallet(wallet);
  const next = [...new Set([...(memorySeen[key] ?? []), ...signatures])].slice(-SEEN_KEEP);
  memorySeen[key] = next;
  return { seen: next, copyableBuys: 0 };
}

/** D02-W04 — drop events older than the stale window. */
export function dropStaleEvents(events: readonly TapeEvent[], nowMs: number, maxAgeMs = STALE_EVENT_MS): { kept: TapeEvent[]; dropped: number } {
  const kept = events.filter((e) => nowMs - (e.blockTimeMs ?? e.observedAtMs) <= maxAgeMs);
  return { kept, dropped: events.length - kept.length };
}

/** D02-W05 — filter duplicate signatures per wallet. */
export function filterDuplicateSignatures(wallet: string, signatures: readonly string[]): { accepted: string[]; dropped: number } {
  const key = normalizeWallet(wallet);
  const known = new Set(memorySeen[key] ?? []);
  const accepted: string[] = [];
  let dropped = 0;
  for (const sig of signatures) {
    if (known.has(sig)) {
      dropped += 1;
      continue;
    }
    known.add(sig);
    accepted.push(sig);
  }
  memorySeen[key] = [...known].slice(-SEEN_KEEP);
  return { accepted, dropped };
}

/** D02-W03 — decode only well-formed swap sides from supplied rows (no RPC). */
export function decodeParsedSwaps(
  rows: readonly { wallet: string; signature: string; mint: string; side: "buy" | "sell" | "unknown"; observedAtMs: number }[],
): TapeEvent[] {
  return rows
    .filter((r) => r.side === "buy" || r.side === "sell")
    .filter((r) => Boolean(r.wallet && r.signature && r.mint))
    .map((r) => ({
      wallet: normalizeWallet(r.wallet),
      signature: r.signature,
      mint: r.mint,
      side: r.side as "buy" | "sell",
      observedAtMs: r.observedAtMs,
    }));
}

/** D02-W06 / D02-W07 — pack buy and sell events separately. */
export function packBuyEvents(events: readonly TapeEvent[]): TapeEvent[] {
  return events.filter((e) => e.side === "buy");
}
export function packSellEvents(events: readonly TapeEvent[]): TapeEvent[] {
  return events.filter((e) => e.side === "sell");
}

/** D02-W08 — score multi-wallet overlap on a mint (0–1). */
export function multiWalletOverlapScore(events: readonly TapeEvent[], mint: string, windowMs = 120_000): number {
  const hits = events.filter((e) => e.mint === mint).sort((a, b) => a.observedAtMs - b.observedAtMs);
  if (hits.length < 2) return 0;
  const wallets = new Set<string>();
  let clusters = 0;
  for (let i = 0; i < hits.length; i += 1) {
    const group = new Set<string>([hits[i]!.wallet]);
    for (let j = i + 1; j < hits.length; j += 1) {
      if (hits[j]!.observedAtMs - hits[i]!.observedAtMs > windowMs) break;
      group.add(hits[j]!.wallet);
    }
    if (group.size >= 2) {
      clusters += 1;
      for (const w of group) wallets.add(w);
    }
  }
  return Math.min(1, wallets.size / 10 + clusters / 20);
}

/** D02-W09 — persist seen-set in memory for drills. */
export function persistSeenSet(seen: SeenMap): SeenMap {
  memorySeen = Object.fromEntries(
    Object.entries(seen).map(([w, sigs]) => [normalizeWallet(w), [...new Set(sigs)].slice(-SEEN_KEEP)]),
  );
  return memorySeen;
}

export function loadSeenSet(): SeenMap {
  return memorySeen;
}

/** D02-W01 / D02-W10 — process a tape poll result and report health (no network). */
export function processTapePoll(input: {
  wallets: readonly string[];
  events: readonly TapeEvent[];
  nowMs: number;
}): { accepted: TapeEvent[]; health: TapeHealth } {
  const stale = dropStaleEvents(input.events, input.nowMs);
  const accepted: TapeEvent[] = [];
  let duplicatesDropped = 0;
  for (const e of stale.kept) {
    const { accepted: ok, dropped } = filterDuplicateSignatures(e.wallet, [e.signature]);
    duplicatesDropped += dropped;
    if (ok.length) accepted.push(e);
  }
  const buys = packBuyEvents(accepted);
  const sells = packSellEvents(accepted);
  memoryHealth = {
    walletsWatched: input.wallets.length,
    eventsAccepted: accepted.length,
    staleDropped: stale.dropped,
    duplicatesDropped,
    buysPacked: buys.length,
    sellsPacked: sells.length,
    lastError: null,
  };
  return { accepted, health: memoryHealth };
}

export function tapeHealthReport(): TapeHealth {
  return memoryHealth;
}
