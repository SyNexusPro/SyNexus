import { Link } from "react-router-dom";
import { dexScreenerTokenUrl, jupiterBuyWithSolUrl, jupiterSellForSolUrl } from "../lib/solanaTradeLinks";
import { getTradingFeeBps } from "../lib/tradingFees";
import { useSynexusPlan } from "../hooks/useSynexusPlan";
import { TokenLogo } from "./TokenLogo";
import { ScanHealthPanel } from "./ScanHealthPanel";
import { TradeIntelBuyLink } from "./TradeIntelBuyLink";
import { type GuardianRisk, type Token, tokenRiskLabel } from "../data/tokens";
import { SYN_MINT, SYN_PUMPFUN_URL } from "../config/synToken";

const riskStyles: Record<
  GuardianRisk,
  { label: string; dot: string; border: string }
> = {
  SAFE: {
    label: "var(--risk-safe)",
    dot: "var(--risk-safe)",
    border: "rgba(52, 211, 153, 0.35)",
  },
  WARNING: {
    label: "var(--risk-warning)",
    dot: "var(--risk-warning)",
    border: "rgba(251, 191, 36, 0.35)",
  },
  DANGER: {
    label: "var(--risk-danger)",
    dot: "var(--risk-danger)",
    border: "rgba(248, 113, 113, 0.35)",
  },
};

function formatUsd(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return "Unavailable";
  if (n >= 1) {
    return n.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  }
  if (n >= 0.01) {
    return n.toLocaleString("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 4,
      maximumFractionDigits: 6,
    });
  }
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 6,
    maximumFractionDigits: 8,
  });
}

type Props = { token: Token };

export function TokenCard({ token }: Props) {
  const plan = useSynexusPlan();
  const feeBps = getTradingFeeBps(plan);
  const swapOpts = { feeBps };
  const risk = riskStyles[token.guardianRisk];
  const changeKnown = Number.isFinite(token.change24hPct);
  const up = changeKnown && token.change24hPct >= 0;
  const isSynMint = token.mintAddress === SYN_MINT;
  const chartUrl = isSynMint ? SYN_PUMPFUN_URL : dexScreenerTokenUrl(token.mintAddress, token.symbol);
  const buyUrl = isSynMint ? SYN_PUMPFUN_URL : jupiterBuyWithSolUrl(token.mintAddress, swapOpts) ?? chartUrl;
  const sellUrl = isSynMint ? SYN_PUMPFUN_URL : jupiterSellForSolUrl(token.mintAddress, swapOpts) ?? chartUrl;

  return (
    <article className="token-card">
      <div className="token-card__top">
        <div className="token-card__identity">
          <TokenLogo token={token} />
          <h2 className="token-card__name">
            <span className="token-card__name-text">{token.name}</span>
            <span className="token-card__symbol">{token.symbol}</span>
          </h2>
        </div>
        <div
          className="token-card__risk"
          style={{ borderColor: risk.border, color: risk.label }}
        >
          <span
            className="token-card__risk-dot"
            style={{ background: risk.dot }}
          />
          The SyNexus · {tokenRiskLabel(token)}
        </div>
      </div>
      <div className="token-card__bottom">
        <div>
          <p className="token-card__muted">Price</p>
          <p className="token-card__price">{formatUsd(token.priceUsd)}</p>
        </div>
        <div className="token-card__change-wrap">
          <p className="token-card__muted">24h</p>
          <p className={`token-card__change ${changeKnown ? (up ? "is-up" : "is-down") : ""}`}>
            {changeKnown ? `${up ? "+" : ""}${token.change24hPct.toFixed(2)}%` : "Unavailable"}
          </p>
        </div>
      </div>
      <p className="token-card__message">{token.guardianMessage}</p>
      <ScanHealthPanel token={token} compact />
      {token.mintAddress ? (
        <p className="token-card__mint">
          Mint:{" "}
          {isSynMint ? (
            <a href={SYN_PUMPFUN_URL} target="_blank" rel="noopener noreferrer">
              {token.mintAddress}
            </a>
          ) : (
            <span>{token.mintAddress}</span>
          )}
        </p>
      ) : null}
      <div className="token-card__actions">
        <TradeIntelBuyLink
          token={token}
          href={buyUrl}
          className="token-card__trade token-card__trade--primary"
          side="buy"
        >
          Buy
        </TradeIntelBuyLink>
        <TradeIntelBuyLink token={token} href={sellUrl} className="token-card__trade" side="sell">
          Sell
        </TradeIntelBuyLink>
        <a href={chartUrl} target="_blank" rel="noopener noreferrer" className="token-card__trade token-card__trade--secondary">
          Charts
        </a>
        <Link to={`/token/${token.id}`} className="token-card__details">
          View details
        </Link>
      </div>
    </article>
  );
}
