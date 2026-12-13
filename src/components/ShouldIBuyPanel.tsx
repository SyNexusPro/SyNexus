import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Token } from "../data/tokens";
import { DEEP_SCAN_FREE_LIMIT } from "../config/deepScanDemo";
import { SYNEXUS_PRO_TRIAL_DAYS } from "../config/proTrial";
import { useDeepScanDemo } from "../hooks/useDeepScanDemo";
import { useOpenTitanGate } from "../hooks/useOpenTitanGate";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import {
  hasDeepScanAccess,
  recordDeepScan,
} from "../lib/deepScanDemo";
import { guardTokenScan } from "../lib/securityBot";
import { analyzeShouldIBuy, verdictBeginnerMeta, verdictTone } from "../lib/shouldIBuy";
import { rememberHeraFocus } from "../lib/hera/heraSessionFocus";
import { openTitanChat } from "../lib/openOracleLogin";
import { buildTradeScorecard } from "../lib/tradeScorecard";
import { searchTradeTokens } from "../services/marketDataService";
import { ShareScanButton } from "./ShareScanButton";
import { ResearchTokenTutorialButton } from "./ResearchTokenTutorial";
import { ScanHealthPanel } from "./ScanHealthPanel";
import { TokenLogo } from "./TokenLogo";
import { fetchAlchemySynScanAssist, looksLikeEvmAddress } from "../lib/alchemyWalletClient";

const EASY_EXAMPLES = ["BONK", "SYN", "SOL"] as const;

type Props = {
  poolTokens?: Token[];
  /** Deep link: /?scan=BONK auto-runs once on load */
  initialScan?: string;
  /** Homepage SyNScan presentation. Uses the same scan path. */
  synscan?: boolean;
};

function scanFact(label: string, value: string) {
  return (
    <li>
      <span>{label}</span>
      <strong>{value}</strong>
    </li>
  );
}

function moneyOrUnavailable(value: number | undefined): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  return value.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: value >= 1 ? 2 : 6 });
}

function SyNScanFacts({ token }: { token: Token }) {
  const card = buildTradeScorecard(token);
  const contract =
    token.riskyMintOrFreezeAuthorityActive == null
      ? "Unavailable"
      : token.riskyMintOrFreezeAuthorityActive
        ? "Mint or freeze authority is active"
        : "No active mint or freeze authority reported";
  const honeypot =
    token.highVolumeLowLiquidity == null
      ? "Unavailable"
      : token.highVolumeLowLiquidity
        ? "Thin liquidity against volume"
        : "No thin-liquidity honeypot flag";

  return (
    <ul className="synscan-facts">
      {scanFact("Rug-pull", card.rugPullLabel)}
      {scanFact("Honeypot", honeypot)}
      {scanFact("Liquidity", moneyOrUnavailable(token.liquidityUsd))}
      {scanFact("Top holder", token.topWalletPct == null ? "Unavailable" : `${token.topWalletPct.toFixed(2)}%`)}
      {scanFact("Top 10 holders", token.top10WalletsPct == null ? "Unavailable" : `${token.top10WalletsPct.toFixed(2)}%`)}
      {scanFact("Developer wallet", "Unavailable")}
      {scanFact("Contract security", contract)}
      {scanFact("Risk band", token.riskBand ?? token.guardianRisk)}
    </ul>
  );
}

export function ShouldIBuyVerdict({ token }: { token: Token }) {
  const { isSimple } = useSynexusUIMode();
  const result = analyzeShouldIBuy(token);
  const tone = verdictTone(result.verdict);
  const beginner = verdictBeginnerMeta(result.verdict);

  return (
    <div className={`should-i-buy__verdict should-i-buy__verdict--${tone}${isSimple ? " should-i-buy__verdict--easy-wrap" : ""}`}>
      {isSimple ? (
        <div className="should-i-buy__verdict--easy">
          <span className="should-i-buy__verdict-orb" aria-hidden>
            {beginner.icon}
          </span>
          <div>
            <p className="should-i-buy__verdict-label">{token.symbol} scan</p>
            <p className="should-i-buy__verdict-headline">{beginner.label}</p>
            <p className="should-i-buy__verdict-copy">{beginner.hint}</p>
          </div>
        </div>
      ) : (
        <>
          <p className="should-i-buy__verdict-label">{token.symbol} scan</p>
          <p className="should-i-buy__verdict-headline">{result.headline}</p>
          <p className="should-i-buy__verdict-copy">{result.explanation}</p>
        </>
      )}
      <ShareScanButton result={result} className="should-i-buy__share" />
    </div>
  );
}

export function ShouldIBuyPanel({ poolTokens = [], initialScan = "", synscan = false }: Props) {
  const { isSimple } = useSynexusUIMode();
  const { linked, unlimited, remaining } = useDeepScanDemo();
  const openSignup = useOpenTitanGate();
  const [query, setQuery] = useState(initialScan);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof analyzeShouldIBuy> | null>(null);
  const [evmAssist, setEvmAssist] = useState<string | null>(null);
  const [goPlusNote, setGoPlusNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [scanGate, setScanGate] = useState(false);
  const ranInitialScan = useRef(false);
  const clearScanFromUrl = useRef(Boolean(initialScan.trim()));

  useEffect(() => {
    const q = initialScan.trim();
    if (!q || ranInitialScan.current) return;
    ranInitialScan.current = true;
    setQuery(q);
    void handleAnalyze(q);
  }, [initialScan]);

  async function handleAnalyze(nextQuery?: string) {
    const q = (nextQuery ?? query).trim();
    if (!q) return;

    const scanGuard = guardTokenScan(q);
    if (!scanGuard.allowed) {
      setError(scanGuard.message ?? "Scan blocked — slow down and try again.");
      return;
    }

    setBusy(true);
    setError(null);
    setScanGate(false);
    setResult(null);
    setEvmAssist(null);
    setGoPlusNote(null);
    try {
      if (looksLikeEvmAddress(q)) {
        const assist = await fetchAlchemySynScanAssist({ contract: q });
        const security = assist.security;
        const symbol = assist.token?.symbol ? ` Symbol ${assist.token.symbol}.` : "";
        if (!assist.ok && !security) {
          setEvmAssist(assist.note || assist.error || "EVM SyNScan unavailable.");
          return;
        }
        const flags = security?.reasons?.length ? ` Flags: ${security.reasons.join(", ")}.` : "";
        const gate = security
          ? security.allowed
            ? `GoPlus found no listed block flags${flags}`
            : `GoPlus did not clear this token${flags}`
          : "GoPlus screen unavailable";
        setEvmAssist(
          `SyNScan EVM: ${gate}. ${security?.note || ""} ${symbol} Alchemy metadata is assist-only and never a safety clearance. classifiedSafe=false. No live trading.`,
        );
        return;
      }
      const hits = await searchTradeTokens(q, poolTokens);
      if (hits.length > 1 && !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(q)) {
        const choices = hits
          .slice(0, 3)
          .map((hit) => `${hit.symbol} ${hit.mintAddress?.slice(0, 4) ?? ""}…`)
          .join(", ");
        setError(
          isSimple
            ? `A few coins share that name. Paste the full coin ID. ${choices}`
            : `Several tokens use that name. Paste the mint. ${choices}`,
        );
        return;
      }
      const token = hits[0];
      if (!token) {
        setError(
          isSimple
            ? "Coin not found. Try a name like BONK, or paste the full coin ID from the chart."
            : "Token not found. Enter a token or mint address, or try a symbol such as BONK.",
        );
        return;
      }
      if (!hasDeepScanAccess(linked, token)) {
        setScanGate(true);
        return;
      }
      setResult(analyzeShouldIBuy(token));
      const mint = token.mintAddress?.trim() || "";
      if (mint) {
        const security = await fetchAlchemySynScanAssist({ contract: mint });
        const flags = security.security?.reasons?.length ? ` Flags: ${security.security.reasons.join(", ")}.` : "";
        setGoPlusNote(
          security.security
            ? security.security.allowed
              ? `GoPlus found no listed block flags.${flags} ${security.security.note}`
              : `GoPlus did not clear this token.${flags} ${security.security.note}`
            : "GoPlus screen unavailable. That absence is not a safety clearance.",
        );
      }
      recordDeepScan(token, linked);
      if (clearScanFromUrl.current && typeof window !== "undefined") {
        clearScanFromUrl.current = false;
        window.history.replaceState(null, "", window.location.pathname);
      }
    } catch {
      setError("Lookup failed. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function tryExample(symbol: string) {
    setQuery(symbol);
    void handleAnalyze(symbol);
  }

  const tone = result ? verdictTone(result.verdict) : null;
  const beginner = result ? verdictBeginnerMeta(result.verdict) : null;

  return (
    <section
      className={`should-i-buy${isSimple ? " should-i-buy--easy" : ""}${synscan ? " should-i-buy--synscan" : ""}`}
      aria-labelledby="should-i-buy-title"
      data-tour="scan-panel"
    >
      <div className="should-i-buy__scan-ring" aria-hidden />
      <div className="should-i-buy__head">
        <ResearchTokenTutorialButton />
        <p className="should-i-buy__eyebrow">{synscan ? "SyNexus" : "Instant read"}</p>
        <h2 className="should-i-buy__title" id="should-i-buy-title">
          {synscan ? (
            <>
              <span className="synscan-title__ultra">SyN</span>
              <span className="synscan-title__white">Scan</span>
            </>
          ) : isSimple ? (
            "Token analysis"
          ) : (
            "Scan a token"
          )}
        </h2>
        <p className="should-i-buy__lede">
          {synscan
            ? "Advanced Token Intelligence."
            : "Analyze tokens, uncover risks and explore market intelligence with Hera."}
        </p>
        {!unlimited ? (
          <p className="should-i-buy__demo-count" aria-live="polite">
            {remaining > 0
              ? `${remaining} of ${DEEP_SCAN_FREE_LIMIT} free deep scans left — sign up for unlimited.`
              : `Free deep scans used — sign up to keep scanning.`}
          </p>
        ) : null}
      </div>
      {isSimple ? (
        <div className="should-i-buy__examples" role="group" aria-label="Try an example token" data-tour="scan-examples">
          <span className="should-i-buy__examples-label">Try an example</span>
          {EASY_EXAMPLES.map((symbol) => (
            <button
              key={symbol}
              type="button"
              className="should-i-buy__chip"
              disabled={busy}
              onClick={() => tryExample(symbol)}
            >
              {symbol}
            </button>
          ))}
        </div>
      ) : null}
      <div className="should-i-buy__form">
        <input
          className="should-i-buy__input"
          data-tour="scan-input"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Solana mint, symbol, or 0x EVM contract"
          aria-label="Enter Token, Mint Address, or EVM contract"
          onKeyDown={(e) => {
            if (e.key === "Enter") void handleAnalyze();
          }}
        />
        <button type="button" className="should-i-buy__button" data-tour="scan-submit" disabled={busy} onClick={() => void handleAnalyze()}>
          {busy ? "Scanning…" : synscan ? "Scan Token" : isSimple ? "Scan now" : "Analyze"}
        </button>
      </div>
      {error ? <p className="should-i-buy__error">{error}</p> : null}
      {evmAssist ? (
        <div className="should-i-buy__result" role="status">
          <p className="should-i-buy__eyebrow">SyNScan · Alchemy EVM assist</p>
          <p className="should-i-buy__verdict-copy">{evmAssist}</p>
          <p className="should-i-buy__lede">Not a security clearance. Live trading stays off.</p>
        </div>
      ) : null}
      {scanGate ? (
        <div className="should-i-buy__demo-gate" role="region" aria-label="Sign up to continue scanning">
          <p className="should-i-buy__demo-gate-title">You&apos;ve used your {DEEP_SCAN_FREE_LIMIT} free deep scans</p>
          <p className="should-i-buy__demo-gate-copy">
            Sign up free to unlock unlimited Sentinel reads, watchlists, and {SYNEXUS_PRO_TRIAL_DAYS} days of Pro — no card.
          </p>
          <div className="should-i-buy__demo-gate-actions">
            <button type="button" className="should-i-buy__button" onClick={openSignup}>
              Sign up free
            </button>
            <Link to="/pricing" className="should-i-buy__demo-gate-link">
              See Pro →
            </Link>
          </div>
        </div>
      ) : null}
      {result && beginner ? (
        <div className={`should-i-buy__result should-i-buy__result--${tone}${isSimple ? " should-i-buy__result--easy" : ""}`}>
          <div className={isSimple ? "should-i-buy__result-easy-top" : "should-i-buy__result-top should-i-buy__result-top--scan"}>
            <TokenLogo token={result.token} size="md" className="should-i-buy__logo" />
            <div className="should-i-buy__result-copy">
              {isSimple ? (
                <>
                  <span className="should-i-buy__verdict-orb should-i-buy__verdict-orb--inline" aria-hidden>
                    {beginner.icon}
                  </span>
                  <p className="should-i-buy__token">
                    {result.token.name} ({result.token.symbol})
                  </p>
                  <p className={`should-i-buy__headline should-i-buy__headline--${tone}`}>{beginner.label}</p>
                  <p className="should-i-buy__beginner-hint">{beginner.hint}</p>
                </>
              ) : (
                <>
                  <p className="should-i-buy__token">
                    {result.token.name} ({result.token.symbol})
                  </p>
                  <p className={`should-i-buy__headline should-i-buy__headline--${tone}`}>{result.headline}</p>
                  {result.token.id ? (
                    <Link to={`/token/${result.token.id}`} className="should-i-buy__link">
                      Open token →
                    </Link>
                  ) : null}
                </>
              )}
            </div>
          </div>

          <ScanHealthPanel token={result.token} />

          <p className="should-i-buy__explanation">{result.explanation}</p>
          {synscan ? <SyNScanFacts token={result.token} /> : null}
          {synscan && goPlusNote ? <p className="should-i-buy__explanation">{goPlusNote}</p> : null}
          {synscan ? (
            <button
              type="button"
              className="syn-button"
              onClick={() => {
                rememberHeraFocus(result.token);
                openTitanChat();
              }}
            >
              Ask Hera about this scan
            </button>
          ) : null}

          {isSimple && result.token.id ? (
            <Link to={`/token/${result.token.id}`} className="should-i-buy__easy-next">
              See full token page →
            </Link>
          ) : null}
          <ShareScanButton result={result} className="should-i-buy__share" />
        </div>
      ) : null}
    </section>
  );
}
