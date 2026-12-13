/**
 * Explicit trading authorization for Pantheon members.
 * Wallet connection alone never grants automated trade permission.
 */
import type { MemberTradingAuth } from "./types.js";

const authByUser = new Map<string, MemberTradingAuth>();

function nowIso() {
  return new Date().toISOString();
}

function defaultAuth(userId: string): MemberTradingAuth {
  return {
    userId,
    walletAddress: null,
    tradingAuthorized: false,
    authorizedAt: null,
    expiresAt: null,
    preferences: {
      preferredVenues: ["jupiter", "simulate"],
      maxSlippageBps: 50,
      dailyLossLimitSol: 0.25,
      maxTradeSol: 0.5,
    },
    emergencyStop: false,
  };
}

export function getMemberTradingAuth(userId: string): MemberTradingAuth {
  return authByUser.get(userId) ?? defaultAuth(userId);
}

export function linkWalletAddress(userId: string, walletAddress: string | null): MemberTradingAuth {
  const current = getMemberTradingAuth(userId);
  const next: MemberTradingAuth = {
    ...current,
    walletAddress: walletAddress ? walletAddress.trim() : null,
    // Connecting or changing a wallet always clears trading authorization.
    tradingAuthorized: false,
    authorizedAt: null,
    expiresAt: null,
  };
  authByUser.set(userId, next);
  return next;
}

export function authorizeTrading(
  userId: string,
  input: {
    walletAddress: string;
    preferences?: Partial<MemberTradingAuth["preferences"]>;
    ttlHours?: number;
  },
): MemberTradingAuth {
  const ttl = Math.max(1, Math.min(168, Number(input.ttlHours) || 24));
  const expires = new Date(Date.now() + ttl * 3600_000).toISOString();
  const current = getMemberTradingAuth(userId);
  const patch = input.preferences ?? {};
  const prefs = { ...current.preferences };
  if (patch.maxSlippageBps != null) prefs.maxSlippageBps = Number(patch.maxSlippageBps);
  if (patch.dailyLossLimitSol != null) prefs.dailyLossLimitSol = Number(patch.dailyLossLimitSol);
  if (patch.maxTradeSol != null) prefs.maxTradeSol = Number(patch.maxTradeSol);
  if (Array.isArray(patch.preferredVenues)) prefs.preferredVenues = patch.preferredVenues.map(String);
  prefs.maxSlippageBps = Math.max(1, Math.min(500, Math.floor(prefs.maxSlippageBps) || 50));
  prefs.dailyLossLimitSol = Math.max(0.01, Math.min(50, Number(prefs.dailyLossLimitSol) || 0.25));
  prefs.maxTradeSol = Math.max(0.01, Math.min(100, Number(prefs.maxTradeSol) || 0.5));
  prefs.preferredVenues = Array.isArray(prefs.preferredVenues)
    ? prefs.preferredVenues.map(String).filter(Boolean).slice(0, 12)
    : ["jupiter", "simulate"];

  const next: MemberTradingAuth = {
    userId,
    walletAddress: input.walletAddress.trim(),
    tradingAuthorized: true,
    authorizedAt: nowIso(),
    expiresAt: expires,
    preferences: prefs,
    emergencyStop: false,
  };
  authByUser.set(userId, next);
  return next;
}

export function revokeTradingAuth(userId: string): MemberTradingAuth {
  const current = getMemberTradingAuth(userId);
  const next: MemberTradingAuth = {
    ...current,
    tradingAuthorized: false,
    authorizedAt: null,
    expiresAt: null,
    emergencyStop: true,
  };
  authByUser.set(userId, next);
  return next;
}

export function clearEmergencyStop(userId: string): MemberTradingAuth {
  const current = getMemberTradingAuth(userId);
  const next = { ...current, emergencyStop: false, tradingAuthorized: false, authorizedAt: null, expiresAt: null };
  authByUser.set(userId, next);
  return next;
}

export function assertTradingAllowed(userId: string): { ok: true; auth: MemberTradingAuth } | { ok: false; error: string } {
  const auth = getMemberTradingAuth(userId);
  if (auth.emergencyStop) {
    return { ok: false, error: "Emergency stop is active. Clear it before authorizing trades again." };
  }
  if (!auth.walletAddress) {
    return { ok: false, error: "Connect a wallet first, then explicitly authorize trading permissions." };
  }
  if (!auth.tradingAuthorized) {
    return {
      ok: false,
      error: "Wallet connection alone is not permission to trade. Authorize limited trading permissions to continue.",
    };
  }
  if (auth.expiresAt && Date.parse(auth.expiresAt) <= Date.now()) {
    auth.tradingAuthorized = false;
    authByUser.set(userId, auth);
    return { ok: false, error: "Trading authorization expired. Re-authorize to continue." };
  }
  return { ok: true, auth };
}
