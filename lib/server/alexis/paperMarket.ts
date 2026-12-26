/**
 * Measured paper-market conditions. Never invents liquidity, prices, or security.
 * Paper simulation only. No live trading.
 */
import { fetchBirdeyePriceUsd } from "../market/birdeye.js";
import { buildDexMarketBrief, WRAPPED_SOL_MINT } from "../market/dexscreener.js";
import { fetchRaydiumMarket } from "../market/raydiumMarket.js";
import { fetchRugcheckSummary } from "../market/rugcheck.js";
import { measureHolderConcentration } from "../hera/researchAgents.js";
import { isExitMint } from "../market/buyGate.js";
import { recentSignatures } from "../helius/client.js";

const BASE_NETWORK_FEE_SOL = 0.000005;
const ESTIMATED_PLATFORM_FEE_RATE = 0.0025;
const CONCENTRATION_REJECT_PCT = 50;
const RUG_SCORE_REJECT = 60;

export type PaperMarketConditions = {
  ok: boolean;
  reason: string | null;
  liquidityUsd: number | null;
  priceUsd: number | null;
  slippageBps: number;
  networkFeeSol: number;
  tradingFeeSol: number;
  note: string;
};

function positive(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

export async function measurePaperConditions(input: {
  mint: string;
  amountSol: number;
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<PaperMarketConditions> {
  const fetchImpl = input.fetchImpl || fetch;
  const networkFeeSol = BASE_NETWORK_FEE_SOL;
  const tradingFeeSol = Number((Math.max(0, input.amountSol) * ESTIMATED_PLATFORM_FEE_RATE).toFixed(6));
  const [raydium, dex, rug, holders, solMarket, birdeye] = await Promise.all([
    fetchRaydiumMarket(input.mint, input.env, fetchImpl),
    buildDexMarketBrief({
      address: input.mint,
      chainId: "solana",
      env: input.env,
      fetchImpl,
    }),
    fetchRugcheckSummary(input.mint, input.env, fetchImpl),
    measureHolderConcentration(input.mint, input.env, fetchImpl),
    fetchRaydiumMarket(WRAPPED_SOL_MINT, input.env, fetchImpl),
    fetchBirdeyePriceUsd(input.mint, input.env, fetchImpl),
  ]);

  const dexMint = dex.pair?.baseToken?.address?.trim() || "";
  const dexIdentityOk = !dex.pair || dexMint === input.mint;
  const liquidityUsd = positive(raydium.liquidityUsd) ?? (dexIdentityOk ? positive(dex.pair?.liquidity?.usd) : null);
  const priceUsd =
    positive(raydium.priceUsd) ??
    (dexIdentityOk ? positive(dex.pair?.priceUsd) : null) ??
    positive(birdeye.priceUsd);
  const solPriceUsd = positive(solMarket.priceUsd);
  const prices = [
    positive(raydium.priceUsd),
    dexIdentityOk ? positive(dex.pair?.priceUsd) : null,
    positive(birdeye.priceUsd),
  ].filter((value): value is number => value != null);
  let conflict = false;
  if (prices.length >= 2) {
    const max = Math.max(...prices);
    const min = Math.min(...prices);
    conflict = max > 0 && (max - min) / max > 0.15;
  }
  const slippageBps =
    liquidityUsd != null && solPriceUsd != null
      ? Math.max(1, Math.ceil(((input.amountSol * solPriceUsd) / liquidityUsd) * 10_000))
      : 0;
  const holderMatch = holders.match(/topTokenAccountPct=([0-9.]+)/);
  const topHolderPct = holderMatch ? Number(holderMatch[1]) : null;
  const note = [
    `asOf=${new Date().toISOString()}`,
    `liquidityUsd=${liquidityUsd ?? "unmeasured"}`,
    `priceUsd=${priceUsd ?? "unmeasured"}`,
    `solPriceUsd=${solPriceUsd ?? "unmeasured"}`,
    `estimatedSlippageBps=${slippageBps || "unmeasured"}`,
    `estimatedNetworkFeeSol=${networkFeeSol}`,
    `estimatedTradingFeeSol=${tradingFeeSol}`,
    `priceConflict=${conflict ? "yes" : "none"}`,
    raydium.summary,
    rug.summary,
    holders,
    birdeye.summary,
    "Fee and slippage figures are estimates from measured size and liquidity, not a quoted fill. Not a performance claim.",
  ].join(" ");

  const fail = (reason: string): PaperMarketConditions => ({
    ok: false,
    reason,
    liquidityUsd,
    priceUsd,
    slippageBps,
    networkFeeSol,
    tradingFeeSol,
    note,
  });

  if (!dexIdentityOk) {
    return fail("DexScreener pair identity does not match the requested mint. Paper opportunity rejected.");
  }
  if (!rug.ok) return fail("Critical security data unavailable: RugCheck did not return a report. Paper opportunity rejected.");
  if (rug.rugged === true) return fail("RugCheck reports this token as rugged. Paper opportunity rejected.");
  if (rug.scoreNormalised != null && rug.scoreNormalised >= RUG_SCORE_REJECT) {
    return fail(`RugCheck normalised risk ${rug.scoreNormalised} is elevated. Paper opportunity rejected.`);
  }
  const dangerHolders = rug.risks.some(
    (risk) =>
      /holder|concentration/i.test(`${risk.name || ""} ${risk.description || ""}`) &&
      /danger|critical|high/i.test(String(risk.level || "")),
  );
  if (dangerHolders) return fail("RugCheck reports dangerous holder concentration. Paper opportunity rejected.");
  if (
    topHolderPct != null &&
    Number.isFinite(topHolderPct) &&
    topHolderPct >= CONCENTRATION_REJECT_PCT &&
    !isExitMint(input.mint)
  ) {
    return fail(`Top token account holds ${topHolderPct.toFixed(2)}% of supply. Paper opportunity rejected.`);
  }
  if (liquidityUsd == null) return fail("Liquidity was not measured. Paper opportunity rejected.");
  if (priceUsd == null) return fail("Token price was not measured. Paper opportunity rejected.");
  if (solPriceUsd == null) return fail("SOL price was not measured, so slippage cannot be estimated. Paper opportunity rejected.");
  if (conflict) return fail("Independent price sources disagree by more than 15%. Paper opportunity rejected.");

  return {
    ok: true,
    reason: null,
    liquidityUsd,
    priceUsd,
    slippageBps,
    networkFeeSol,
    tradingFeeSol,
    note,
  };
}

export async function evaluateCopyWallet(input: {
  wallet: string;
  enabled: boolean;
  env: Record<string, string | undefined>;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; reason: string }> {
  if (!input.enabled) {
    return { ok: false, reason: "Copy trading is not enabled for this account." };
  }
  try {
    const signatures = await recentSignatures(input.env, input.wallet, input.fetchImpl || fetch);
    if (!signatures.length) {
      return {
        ok: false,
        reason: "Copy-trader wallet behavior was not measured. No recent signatures were available, so the paper copy was rejected.",
      };
    }
    const failed = signatures.filter((row) => row.failed).length;
    return {
      ok: true,
      reason: `Copy wallet recentSignatures=${signatures.length} failed=${failed}. Win rate was not measured and is not claimed.`,
    };
  } catch {
    return {
      ok: false,
      reason: "Copy-trader wallet behavior is unavailable. Paper copy rejected rather than inventing performance.",
    };
  }
}
