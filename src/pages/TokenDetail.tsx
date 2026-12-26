import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { TokenLogo } from "../components/TokenLogo";
import { ScanHealthPanel } from "../components/ScanHealthPanel";
import { ShouldIBuyVerdict } from "../components/ShouldIBuyPanel";
import { TradeIntelligenceScorecard } from "../components/TradeIntelligenceScorecard";
import { TradeIntelBuyLink } from "../components/TradeIntelBuyLink";
import {
  TitanMarketChart,
  type TitanChartCandle,
  type TitanChartLinePoint,
} from "../components/TitanMarketChart";
import { submitSynexusReport } from "../lib/reportSubmission";
import { withTimeout } from "../lib/withTimeout";
import { recordTokenView } from "../lib/walletHealth";
import { trackSiteEvent } from "../lib/siteAnalytics";
import { dexScreenerTokenUrl, jupiterBuyWithSolUrl, jupiterSellForSolUrl } from "../lib/solanaTradeLinks";
import { getTradingFeeBps } from "../lib/tradingFees";
import { useSynexusPlan } from "../hooks/useSynexusPlan";
import { isTradingEnabled, tradePath } from "../config/trading";
import { SYN_MINT, SYN_PUMPFUN_URL } from "../config/synToken";
import type { Token } from "../data/tokens";
import {
  fetchTokenDetailById,
  fetchTokenPriceHistory,
  type PriceHistoryPoint,
  type PriceHistoryRange,
  type PriceHistoryResult,
} from "../services/marketDataService";
import type { UTCTimestamp } from "lightweight-charts";

function formatUsd(n: number): string {
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: n >= 1 ? 2 : 8,
  });
}

const CHART_RANGE_META: Record<PriceHistoryRange, { button: string; refreshMs: number }> = {
  "1m": { button: "1m", refreshMs: 15_000 },
  "5m": { button: "5m", refreshMs: 20_000 },
  "15m": { button: "15m", refreshMs: 30_000 },
  "1h": { button: "1h", refreshMs: 60_000 },
  "4h": { button: "4h", refreshMs: 60_000 },
  "1D": { button: "1D", refreshMs: 120_000 },
  "1W": { button: "1W", refreshMs: 300_000 },
};

const chartRanges: PriceHistoryRange[] = ["1m", "5m", "15m", "1h", "4h", "1D", "1W"];

/** Real OHLC when the provider sent it. Close-only series still draws a candle from the previous close. */
function historyToChartSeries(points: PriceHistoryPoint[]): {
  candles: TitanChartCandle[];
  lineData: TitanChartLinePoint[];
  volume: TitanChartLinePoint[];
} {
  const candles: TitanChartCandle[] = [];
  const lineData: TitanChartLinePoint[] = [];
  const volume: TitanChartLinePoint[] = [];
  let prevClose: number | null = null;

  for (const point of points) {
    const time = Math.floor(point.timestamp / 1000) as UTCTimestamp;
    const close = point.priceUsd;
    if (!Number.isFinite(close) || close <= 0) continue;
    const open = point.open ?? prevClose ?? close;
    const high = point.high ?? Math.max(open, close);
    const low = point.low ?? Math.min(open, close);
    candles.push({ time, open, high, low, close });
    lineData.push({ time, value: close });
    if (point.volumeUsd != null && Number.isFinite(point.volumeUsd)) {
      volume.push({ time, value: point.volumeUsd });
    }
    prevClose = close;
  }

  return { candles, lineData, volume };
}

function metricOrUnavailable(value: number | undefined, format: (n: number) => string): string {
  return value != null && Number.isFinite(value) ? format(value) : "Unavailable";
}

export function TokenDetail() {
  const { tokenId } = useParams();
  const plan = useSynexusPlan();
  const feeBps = getTradingFeeBps(plan);
  const swapOpts = { feeBps };
  const [token, setToken] = useState<Token | null>(null);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [reportDetails, setReportDetails] = useState("");
  const [reportBusy, setReportBusy] = useState(false);
  const [reportNote, setReportNote] = useState<string | null>(null);
  const [chartRange, setChartRange] = useState<PriceHistoryRange>("1h");
  const [chartFull, setChartFull] = useState(false);
  const [copied, setCopied] = useState(false);
  const [priceHistory, setPriceHistory] = useState<PriceHistoryResult | null>(null);
  const [chartState, setChartState] = useState<"loading" | "ready" | "error">("loading");
  const [chartTick, setChartTick] = useState(() => Date.now());

  useEffect(() => {
    if (!tokenId) {
      setToken(null);
      setLoadState("error");
      return;
    }

    let cancelled = false;
    setToken(null);
    setPriceHistory(null);
    setLoadState("loading");

    void (async () => {
      try {
        const detail = await withTimeout(fetchTokenDetailById(decodeURIComponent(tokenId)));
        if (cancelled) return;
        setToken(detail);
        setLoadState("ready");
        if (detail) {
          trackSiteEvent("token_view", {
            path: `/token/${detail.id}`,
            meta: { symbol: detail.symbol },
          });
        }
      } catch {
        if (cancelled) return;
        setToken(null);
        setLoadState("error");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [tokenId]);

  useEffect(() => {
    if (!token) return;

    let cancelled = false;
    async function loadChart() {
      if (!token) return;
      setChartState("loading");
      try {
        const history = await withTimeout(fetchTokenPriceHistory(token, chartRange), 20_000);
        if (cancelled) return;
        setPriceHistory(history);
        setChartState("ready");
      } catch {
        if (cancelled) return;
        setPriceHistory(null);
        setChartState("error");
      }
    }

    void loadChart();
    const intervalId = window.setInterval(() => void loadChart(), CHART_RANGE_META[chartRange].refreshMs);

    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [chartRange, token]);

  useEffect(() => {
    const intervalId = window.setInterval(() => setChartTick(Date.now()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  useEffect(() => {
    if (token) recordTokenView(token);
  }, [token]);

  async function handleReport() {
    if (!token) return;
    setReportBusy(true);
    setReportNote(null);
    const result = await submitSynexusReport({
      tokenSymbol: token.symbol,
      tokenName: token.name,
      tokenAddress: token.mintAddress,
      details: reportDetails.trim() || undefined,
    });
    setReportBusy(false);
      if (result.ok) {
        setReportNote(
          result.channel === "supabase"
            ? "Report submitted to SyNexus."
            : "Report saved on this device.",
        );
      setReportDetails("");
    } else {
      setReportNote(result.message);
    }
  }

  if (loadState === "loading") {
    return (
      <div className="page">
        <div className="detail-loading">
          <p className="detail-loading__pulse">Loading token…</p>
        </div>
      </div>
    );
  }

  if (loadState === "error" || !token) {
    return (
      <div className="page">
        <div className="feed-status feed-status--error">
          {loadState === "error"
            ? "Could not load this token. Try again later."
            : "Token not found."}
        </div>
        <Link to="/" className="detail-back">
          Back to feed
        </Link>
      </div>
    );
  }

  const isSynMint = token.mintAddress === SYN_MINT;
  const isMarketAsset = token.assetKind === "market" || !token.mintAddress;
  const chartUrl = isSynMint
    ? SYN_PUMPFUN_URL
    : token.mintAddress
      ? dexScreenerTokenUrl(token.mintAddress, token.symbol)
      : token.coingeckoId
        ? `https://www.coingecko.com/en/coins/${encodeURIComponent(token.coingeckoId)}`
        : "https://www.coingecko.com";
  const buySwapUrl = isSynMint
    ? SYN_PUMPFUN_URL
    : token.mintAddress
      ? jupiterBuyWithSolUrl(token.mintAddress, swapOpts) ?? chartUrl
      : chartUrl;
  const sellSwapUrl = isSynMint
    ? SYN_PUMPFUN_URL
    : token.mintAddress
      ? jupiterSellForSolUrl(token.mintAddress, swapOpts) ?? chartUrl
      : chartUrl;
  const explorerUrl = token.mintAddress
    ? `https://solscan.io/token/${token.mintAddress}`
    : token.coingeckoId
      ? `https://www.coingecko.com/en/coins/${encodeURIComponent(token.coingeckoId)}`
      : "https://www.coingecko.com";
  const aboutText = token.description?.trim() || "Verified data unavailable";
  const chartSeries = historyToChartSeries(priceHistory?.points ?? []);
  const latestPoint = priceHistory?.points.at(-1);
  const firstPoint = priceHistory?.points[0];
  const latestPrice = latestPoint?.priceUsd ?? token.priceUsd;
  const firstPrice = firstPoint?.priceUsd ?? token.priceUsd;
  const chartChangePct = firstPrice ? ((latestPrice - firstPrice) / firstPrice) * 100 : 0;
  const secondsSinceUpdate = priceHistory
    ? Math.max(0, Math.floor((chartTick - priceHistory.updatedAt) / 1000))
    : 0;

  return (
    <div className="page">
      <section className="detail-header">
        <div className="detail-header__brand">
          <TokenLogo token={token} size="md" />
          <div className="detail-header__titles">
            <p className="detail-header__eyebrow">
              {isMarketAsset ? "Market coin" : "Token detail"}
              {token.marketCapRank != null ? ` · Rank #${token.marketCapRank}` : ""}
            </p>
            <h1 className="detail-header__title">
              {token.name} ({token.symbol})
            </h1>
            <p className="detail-header__contract">
              {token.mintAddress ? (
                <>
                  Contract: <span>{token.mintAddress}</span>
                  <button
                    type="button"
                    className="detail-copy"
                    onClick={() => {
                      void navigator.clipboard.writeText(token.mintAddress ?? "").then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1600);
                      });
                    }}
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </>
              ) : (
                <>Market id: <span>{token.coingeckoId || token.id}</span></>
              )}
            </p>
          </div>
        </div>
      </section>

      <section className="detail-about" aria-label="About this coin">
        <h2>About {token.name}</h2>
        {token.categories?.length ? (
          <p className="detail-about__tags">{token.categories.join(" · ")}</p>
        ) : null}
        <p className="detail-about__body">{aboutText}</p>
        {token.genesisDate ? (
          <p className="detail-about__meta">Genesis {token.genesisDate}</p>
        ) : null}
      </section>

      <section className="detail-chart">
        <div className="detail-chart__head">
          <div>
            <h2>Live price graph</h2>
            <p>
              {priceHistory?.source === "live"
                ? `${priceHistory.provider ? `${priceHistory.provider} · ` : ""}${priceHistory.intervalLabel} candles · ${priceHistory.windowLabel}`
                : "Live chart history is unavailable"}
            </p>
          </div>
          <span>{secondsSinceUpdate}s ago</span>
        </div>
        <div className="detail-chart__toolbar" aria-label="Chart range">
          {chartRanges.map((range) => (
            <button
              type="button"
              className={chartRange === range ? "is-active" : ""}
              key={range}
              onClick={() => setChartRange(range)}
            >
              {CHART_RANGE_META[range].button}
            </button>
          ))}
          <button type="button" onClick={() => setChartFull((open) => !open)}>
            {chartFull ? "Close" : "Full screen"}
          </button>
        </div>
        <div className="detail-chart__line-wrap detail-chart__line-wrap--titan">
          {chartState === "error" ? (
            <p className="detail-chart__empty">Could not load chart history.</p>
          ) : chartState === "loading" && !priceHistory ? (
            <p className="detail-chart__empty">Loading Titan market chart...</p>
          ) : priceHistory && priceHistory.points.length < 2 ? (
            <p className="detail-chart__empty">Live chart history is unavailable.</p>
          ) : (
            <TitanMarketChart
              symbol={`${token.symbol}/USD`}
              candles={chartSeries.candles}
              lineData={chartSeries.lineData}
              volume={chartSeries.volume}
              height={chartFull ? Math.max(480, window.innerHeight - 120) : 430}
              fullscreen={chartFull}
            />
          )}
          <div className="detail-chart__value">
            <p>{formatUsd(latestPrice)}</p>
            <span className={chartChangePct >= 0 ? "is-up" : "is-down"}>
              {chartChangePct >= 0 ? "+" : ""}
              {chartChangePct.toFixed(2)}%
            </span>
          </div>
        </div>
      </section>

      {chartSeries.volume.length ? null : (
        <p className="detail-chart__note">Volume history is unavailable for this timeframe.</p>
      )}

      <section className="detail-metrics">
        <article>
          <p>Price</p>
          <h3>{token.priceUsd > 0 ? formatUsd(token.priceUsd) : "Unavailable"}</h3>
        </article>
        <article>
          <p>24h change</p>
          <h3 className={Number.isFinite(token.change24hPct) ? (token.change24hPct >= 0 ? "is-up" : "is-down") : undefined}>
            {Number.isFinite(token.change24hPct)
              ? `${token.change24hPct >= 0 ? "+" : ""}${token.change24hPct.toFixed(2)}%`
              : "Unavailable"}
          </h3>
        </article>
        <article>
          <p>Volume</p>
          <h3>{metricOrUnavailable(token.volume24hUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>Liquidity</p>
          <h3>{metricOrUnavailable(token.liquidityUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>Market cap</p>
          <h3>{metricOrUnavailable(token.marketCapUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>Fully diluted value</p>
          <h3>{metricOrUnavailable(token.fdvUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>24h buys</p>
          <h3>{metricOrUnavailable(token.buys24h, (n) => n.toLocaleString("en-US"))}</h3>
        </article>
        <article>
          <p>24h sells</p>
          <h3>{metricOrUnavailable(token.sells24h, (n) => n.toLocaleString("en-US"))}</h3>
        </article>
        <article>
          <p>Top holder</p>
          <h3>{metricOrUnavailable(token.topWalletPct, (n) => `${n.toFixed(2)}%`)}</h3>
        </article>
        <article>
          <p>Top 5 holders</p>
          <h3>{metricOrUnavailable(token.top5WalletsPct, (n) => `${n.toFixed(2)}%`)}</h3>
        </article>
        <article>
          <p>Top 10 holders</p>
          <h3>{metricOrUnavailable(token.top10WalletsPct, (n) => `${n.toFixed(2)}%`)}</h3>
        </article>
        <article>
          <p>24h high</p>
          <h3>{metricOrUnavailable(token.high24hUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>24h low</p>
          <h3>{metricOrUnavailable(token.low24hUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>All-time high</p>
          <h3>{metricOrUnavailable(token.athUsd, formatUsd)}</h3>
        </article>
        <article>
          <p>Circulating supply</p>
          <h3>
            {metricOrUnavailable(token.circulatingSupply, (n) =>
              n.toLocaleString("en-US", { maximumFractionDigits: 0 }),
            )}
          </h3>
        </article>
      </section>

      {!isMarketAsset ? (
        <>
          <ScanHealthPanel token={token} />
          <TradeIntelligenceScorecard token={token} />
          <ShouldIBuyVerdict token={token} />
        </>
      ) : null}

      <section className="detail-trade-panel">
        <div>
          <h2>{isMarketAsset ? "Market links" : "Trade actions"}</h2>
          <p>
            {isMarketAsset
              ? "This board row is a global market coin. Open the public profile for deeper research. Solana mint swaps appear when a Solana contract is known."
              : isTradingEnabled()
                ? isSynMint
                  ? "Swap in SyNexus uses Jupiter routes plus Titan safety. $SYN still trades on pump.fun until it graduates."
                  : "Swap in SyNexus uses Jupiter routes plus Titan safety. External Jupiter and DexScreener stay available."
                : isSynMint
                  ? "Buy and sell $SYN on pump.fun — connect your wallet there."
                  : "Jupiter opens with SOL swaps prefilled — connect your wallet and confirm. Charts stay on DexScreener."}
          </p>
        </div>
        <div className="detail-trade-panel__actions">
          {isTradingEnabled() && token.mintAddress ? (
            <Link to={tradePath({ mint: token.mintAddress, side: "buy" })} className="detail-trade-panel__buy">
              Swap in SyNexus
            </Link>
          ) : null}
          {token.mintAddress ? (
            <>
              <TradeIntelBuyLink
                token={token}
                href={buySwapUrl}
                className="detail-trade-panel__buy"
                side="buy"
              >
                {isSynMint ? `Buy ${token.symbol} on pump.fun` : `Buy ${token.symbol}`}
              </TradeIntelBuyLink>
              <TradeIntelBuyLink token={token} href={sellSwapUrl} side="sell">
                {isSynMint ? `Sell ${token.symbol} on pump.fun` : `Sell ${token.symbol}`}
              </TradeIntelBuyLink>
            </>
          ) : null}
          <a href={chartUrl} target="_blank" rel="noopener noreferrer" className="detail-trade-panel__charts">
            {isSynMint ? "pump.fun" : isMarketAsset ? "Open market profile" : "Charts"}
          </a>
        </div>
      </section>

      <section className="detail-guardian">
        <h2>The SyNexus</h2>
        <p className="detail-guardian__lede">Sentinel intelligence for this token</p>
        <p>{token.guardianMessage}</p>
      </section>

      <section className="detail-risk">
        <h2>Risk score</h2>
        <p className="detail-risk__score">{token.riskScore ?? 50}/100</p>
        {token.confidence != null ? (
          <p className="detail-risk__confidence">Confidence: {token.confidence}%</p>
        ) : null}
        <h3>Risk reasons</h3>
        <ul>
          {(token.riskReasons ?? ["No detailed reasons yet."]).map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
      </section>

      <section className="detail-report-block">
        <label className="detail-report-block__label" htmlFor="report-details">
          Report suspicious token (optional note)
        </label>
        <textarea
          id="report-details"
          className="detail-report-block__textarea"
          rows={3}
          value={reportDetails}
          onChange={(e) => setReportDetails(e.target.value)}
          placeholder="Why does this look suspicious?"
        />
        <button
          type="button"
          className="detail-report"
          disabled={reportBusy}
          onClick={handleReport}
        >
          {reportBusy ? "Submitting…" : "Submit report"}
        </button>
        {reportNote ? <p className="detail-report-block__note">{reportNote}</p> : null}
      </section>

      <section className="detail-links">
        <h2>External links</h2>
        <a href={chartUrl} target="_blank" rel="noopener noreferrer">
          {isSynMint ? "Open pump.fun" : token.mintAddress ? "Open DexScreener" : "Open market profile"}
        </a>
        <a href={explorerUrl} target="_blank" rel="noopener noreferrer">
          {token.mintAddress ? "Open Solana explorer" : "Open CoinGecko"}
        </a>
        {token.homepageUrl ? (
          <a href={token.homepageUrl} target="_blank" rel="noopener noreferrer">
            Official site
          </a>
        ) : null}
        {token.twitterUrl ? (
          <a href={token.twitterUrl} target="_blank" rel="noopener noreferrer">
            X / Twitter
          </a>
        ) : null}
        {token.telegramUrl ? (
          <a href={token.telegramUrl} target="_blank" rel="noopener noreferrer">
            Telegram
          </a>
        ) : null}
      </section>

      <Link to="/" className="detail-back">
        Back to feed
      </Link>
    </div>
  );
}
