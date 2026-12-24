import type { Token } from "../data/tokens";
import { tokenLooksLikeSigningTrap } from "./helixWatch";
import { buildTradeScorecard } from "./tradeScorecard";

export type BuyVerdict = "AVOID" | "HIGH_RISK" | "WATCH" | "OK";

export type ShouldIBuyResult = {
  verdict: BuyVerdict;
  headline: string;
  explanation: string;
  token: Token;
};

const VERDICT_HEADLINE: Record<BuyVerdict, string> = {
  AVOID: "Avoid",
  HIGH_RISK: "High risk",
  WATCH: "Watch",
  OK: "Caution — size small",
};

export function analyzeShouldIBuy(token: Token): ShouldIBuyResult {
  const card = buildTradeScorecard(token);
  let verdict: BuyVerdict = "WATCH";

  if (
    token.guardianRisk === "DANGER" ||
    card.rugPullWarning === "elevated" ||
    card.riskScore >= 65 ||
    tokenLooksLikeSigningTrap(token)
  ) {
    verdict = "AVOID";
  } else if (token.guardianRisk === "WARNING" || card.riskScore >= 45 || (card.whaleActivity ?? 0) >= 55) {
    verdict = "HIGH_RISK";
  } else if (
    card.riskScore >= 28 ||
    card.rugPullWarning === "watch" ||
    card.liquidityHealth < 50 ||
    token.liquidityUsd == null ||
    (token.topWalletPct == null && token.top10WalletsPct == null)
  ) {
    verdict = "WATCH";
  } else {
    verdict = "OK";
  }

  const explanation = buildPlainEnglish(token, card, verdict);

  return {
    verdict,
    headline: VERDICT_HEADLINE[verdict],
    explanation,
    token,
  };
}

function buildPlainEnglish(
  token: Token,
  card: ReturnType<typeof buildTradeScorecard>,
  verdict: BuyVerdict,
): string {
  const parts: string[] = [];

  if (verdict === "AVOID") {
    if (tokenLooksLikeSigningTrap(token)) {
      parts.push(
        `${token.symbol} looks like a Helix signing trap (phishing / claim bait in the name). Do not connect a wallet or paste a seed.`,
      );
    } else {
      parts.push(
        `${token.symbol} is flashing serious Sentinel warnings. Risk score is ${card.riskScore}/100 with ${card.rugPullLabel.toLowerCase()}.`,
      );
    }
  } else if (verdict === "HIGH_RISK") {
    parts.push(
      `${token.symbol} is tradable only with extreme caution. Sentinels see ${token.guardianRisk.toLowerCase()} conditions and whale concentration is elevated.`,
    );
  } else if (verdict === "WATCH") {
    if (token.liquidityUsd == null || (token.topWalletPct == null && token.top10WalletsPct == null)) {
      parts.push(
        `${token.symbol} cannot be treated as clear. Required scan fields are unavailable, so this is not a clearance.`,
      );
    } else {
      parts.push(
        `${token.symbol} is not clean enough to buy yet. Momentum and liquidity look mixed — wait for a clearer read.`,
      );
    }
  } else {
    parts.push(
      `${token.symbol} passes a basic screen, but no memecoin is safe. Liquidity health is ${card.liquidityHealth}/100 — still verify the coin ID and size small. A SynScan result is not a safety guarantee.`,
    );
  }

  if ((card.whaleActivity ?? 0) >= 50) {
    parts.push(`Whale activity is high (top wallets control a large share).`);
  } else if (card.momentumScore >= 60) {
    parts.push(`Momentum is running hot (${token.change24hPct >= 0 ? "+" : ""}${token.change24hPct.toFixed(1)}% 24h).`);
  }

  if (token.liquidityUsd == null) {
    parts.push(`Liquidity is unavailable, so this scan cannot treat the pool as safe.`);
  } else if (card.liquidityHealth < 45) {
    parts.push(`Liquidity is thin for this volume — exits may slip.`);
  }

  if (token.topWalletPct == null && token.top10WalletsPct == null) {
    parts.push(`Holder concentration is unavailable. Missing holder data is not a clearance.`);
  }

  return parts.join(" ");
}

export function verdictTone(verdict: BuyVerdict): "bad" | "mid" | "warn" | "good" {
  switch (verdict) {
    case "AVOID":
      return "bad";
    case "HIGH_RISK":
      return "warn";
    case "WATCH":
      return "mid";
    default:
      return "good";
  }
}

/** Plain labels for Easy mode — no jargon. */
export function verdictBeginnerMeta(verdict: BuyVerdict): {
  icon: string;
  label: string;
  hint: string;
} {
  switch (verdict) {
    case "AVOID":
      return { icon: "⛔", label: "Avoid", hint: "Risk signals are elevated." };
    case "HIGH_RISK":
      return { icon: "⚠️", label: "High risk", hint: "Review the risk signals before acting." };
    case "WATCH":
      return { icon: "👀", label: "Wait", hint: "Signals are mixed. Review before acting." };
    default:
      return { icon: "✓", label: "Within range", hint: "Verify the token or mint address before acting." };
  }
}
