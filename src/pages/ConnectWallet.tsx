import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useConnectedWallet } from "../context/ConnectedWalletContext";
import { SYN_WALLET_PRODUCT_NAME, SYN_WALLET_TAGLINE } from "../config/synWallet";
import { isTradingEnabled, tradePath } from "../config/trading";
import { isAppKitConfigured } from "../lib/reown/appkitMeta";
import { sendSolViaExternalWallet } from "../lib/reown/sendSol";
import { shortenAddress } from "../lib/synWallet/crypto";
import {
  fetchRecentSignatures,
  fetchSolBalance,
  fetchTokenBalances,
  type SynTokenBalance,
} from "../lib/synWallet/chain";
import { JUPITER_SOL_MINT } from "../lib/solanaTradeLinks";
import { MultiChainAlchemyPanel } from "../components/MultiChainAlchemyPanel";
import { getAccessToken } from "../lib/authSession";
import { syncMemberWalletMonitor } from "../lib/alchemyWalletClient";

type Panel = "home" | "receive" | "send";

/**
 * SyN Wallet dashboard — external wallets via Reown AppKit / WalletConnect only.
 * Never creates seeds, never holds keys, never routes funds through SyNexus wallets.
 */
export function ConnectWallet() {
  const wallet = useConnectedWallet();
  const configured = isAppKitConfigured();
  const [panel, setPanel] = useState<Panel>("home");
  const [sol, setSol] = useState<number | null>(null);
  const [solUsd, setSolUsd] = useState<number | null>(null);
  const [tokens, setTokens] = useState<SynTokenBalance[]>([]);
  const [activity, setActivity] = useState<{ signature: string; err: unknown }[]>([]);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sendTo, setSendTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [sendBusy, setSendBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sendSig, setSendSig] = useState<string | null>(null);
  const monitoredAddressRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const token = await getAccessToken();
      if (cancelled) return;
      const prev = monitoredAddressRef.current;
      if (!wallet.address) {
        setSol(null);
        setTokens([]);
        setActivity([]);
        setPanel("home");
        if (prev && token) {
          await syncMemberWalletMonitor({
            action: "disconnect",
            address: prev,
            accessToken: token,
            network: "solana-mainnet",
          }).catch(() => null);
        }
        monitoredAddressRef.current = null;
        return;
      }
      if (prev && prev !== wallet.address && token) {
        await syncMemberWalletMonitor({
          action: "disconnect",
          address: prev,
          accessToken: token,
          network: "solana-mainnet",
        }).catch(() => null);
      }
      if (token) {
        await syncMemberWalletMonitor({
          action: "connect",
          address: wallet.address,
          accessToken: token,
          network: "solana-mainnet",
        }).catch(() => null);
      }
      monitoredAddressRef.current = wallet.address;
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet.address]);

  useEffect(() => {
    if (!wallet.address) {
      return;
    }
    /** Prefer AppKit snapshot (Token program + Token-2022) when the context already loaded it. */
    if (wallet.snapshot?.address === wallet.address) {
      setSol(wallet.snapshot.sol);
      setTokens(
        wallet.snapshot.tokens.slice(0, 40).map((t) => ({
          mint: t.mint,
          amount: t.raw,
          decimals: t.decimals,
          uiAmount: t.uiAmount,
        })),
      );
    }
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setLoadError(null);
      try {
        const [bal, toks, sigs, priceRes] = await Promise.all([
          wallet.snapshot?.address === wallet.address
            ? Promise.resolve({ sol: wallet.snapshot.sol, lamports: 0 })
            : fetchSolBalance(wallet.address!),
          wallet.snapshot?.address === wallet.address
            ? Promise.resolve(
                wallet.snapshot.tokens.map((t) => ({
                  mint: t.mint,
                  amount: t.raw,
                  decimals: t.decimals,
                  uiAmount: t.uiAmount,
                })) as SynTokenBalance[],
              )
            : fetchTokenBalances(wallet.address!).catch(() => [] as SynTokenBalance[]),
          fetchRecentSignatures(wallet.address!, 10).catch(() => []),
          fetch("/api/markets/coin?id=solana", { signal: AbortSignal.timeout(10_000) })
            .then((r) => (r.ok ? r.json() : null))
            .catch(() => null),
        ]);
        if (cancelled) return;
        setSol(bal.sol);
        setTokens(toks.slice(0, 40));
        setActivity(sigs.map((s) => ({ signature: s.signature, err: s.err })));
        const price = Number(priceRes?.profile?.priceUsd);
        setSolUsd(Number.isFinite(price) ? price : null);
      } catch (err) {
        if (!cancelled) setLoadError(err instanceof Error ? err.message : "Could not load balances.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [wallet.address, wallet.snapshot]);

  const portfolioUsd = useMemo(() => {
    if (sol == null || solUsd == null) return null;
    return sol * solUsd;
  }, [sol, solUsd]);

  async function copyAddress() {
    if (!wallet.address) return;
    await navigator.clipboard.writeText(wallet.address);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function onSend() {
    if (!wallet.address || !wallet.provider) return;
    setSendBusy(true);
    setSendError(null);
    setSendSig(null);
    try {
      const signature = await sendSolViaExternalWallet({
        fromAddress: wallet.address,
        toAddress: sendTo,
        solAmount: Number(sendAmount),
        provider: wallet.provider,
      });
      setSendSig(signature);
      await wallet.refresh();
    } catch (err) {
      setSendError(
        err instanceof Error
          ? err.message.includes("reject") || err.message.includes("User")
            ? "Transaction rejected in your wallet."
            : err.message
          : "Send failed.",
      );
    } finally {
      setSendBusy(false);
    }
  }

  if (!wallet.address) {
    return (
      <div className="page syn-wallet syn-wallet--setup">
        <header className="syn-wallet__hero">
          <p className="syn-wallet__eyebrow">{SYN_WALLET_PRODUCT_NAME}</p>
          <h1 className="syn-wallet__title">Your wallet. Your keys.</h1>
          <p className="syn-wallet__lede">
            {SYN_WALLET_TAGLINE} Connect Phantom, Solflare, Backpack, Jupiter Mobile, and other WalletConnect-compatible
            Solana wallets through Reown AppKit. SyNexus never generates recovery phrases, never stores private keys, and
            never routes funds through SyNexus-owned wallets.
          </p>
        </header>

        <div className="syn-wallet__stack">
          <button
            type="button"
            className="syn-button syn-wallet__connect"
            disabled={wallet.busy || !configured}
            onClick={() => void wallet.connect()}
          >
            {wallet.busy ? "Opening…" : "Connect Wallet"}
          </button>
          {!configured ? (
            <p role="status">
              Set <code>VITE_WALLETCONNECT_PROJECT_ID</code> (Reown / WalletConnect Cloud) to enable connect.
            </p>
          ) : (
            <p className="syn-wallet__fine">
              Desktop shows a QR. Mobile deep-links into your wallet app. Every send, swap, or burn requires your
              explicit approval there.
            </p>
          )}
          {wallet.error ? <p className="syn-wallet__error" role="alert">{wallet.error}</p> : null}
          <p className="syn-wallet__fine">
            <Link to="/get-burnt">Get Burnt</Link>
            {" · "}
            <Link to="/trust">Trust</Link>
            {" · "}
            <Link to="/">SyNScan</Link>
            {isTradingEnabled() ? (
              <>
                {" · "}
                <Link to={tradePath()}>Trade</Link>
              </>
            ) : null}
          </p>
        </div>
      </div>
    );
  }

  if (panel === "receive") {
    return (
      <div className="page syn-wallet">
        <button type="button" className="syn-wallet__back" onClick={() => setPanel("home")}>
          ← Back
        </button>
        <header className="syn-wallet__hero">
          <h1 className="syn-wallet__title">Receive</h1>
          <p className="syn-wallet__lede">
            Share this Solana address. Only send SOL / SPL on Solana. SyNexus never custodial-deposits for you.
          </p>
        </header>
        <div className="syn-wallet__receive-box">
          <p className="syn-wallet__receive-addr">{wallet.address}</p>
          <button type="button" className="syn-wallet__cta syn-wallet__cta--uv" onClick={() => void copyAddress()}>
            {copied ? "Copied" : "Copy address"}
          </button>
        </div>
      </div>
    );
  }

  if (panel === "send") {
    return (
      <div className="page syn-wallet">
        <button type="button" className="syn-wallet__back" onClick={() => setPanel("home")}>
          ← Back
        </button>
        <header className="syn-wallet__hero">
          <h1 className="syn-wallet__title">Send SOL</h1>
          <p className="syn-wallet__lede">
            Built here, signed only in your connected wallet. Reject in your wallet app to cancel.
          </p>
        </header>
        <div className="syn-wallet__stack">
          <label className="syn-wallet__field">
            <span>To address</span>
            <input value={sendTo} onChange={(e) => setSendTo(e.target.value)} spellCheck={false} autoComplete="off" />
          </label>
          <label className="syn-wallet__field">
            <span>Amount (SOL)</span>
            <input
              value={sendAmount}
              onChange={(e) => setSendAmount(e.target.value)}
              inputMode="decimal"
              placeholder="0.00"
            />
          </label>
          {sendError ? <p className="syn-wallet__error" role="alert">{sendError}</p> : null}
          {sendSig ? (
            <p className="syn-wallet__ok">
              Sent.{" "}
              <a href={`https://solscan.io/tx/${sendSig}`} target="_blank" rel="noreferrer">
                View on Solscan
              </a>
            </p>
          ) : null}
          <button
            type="button"
            className="syn-wallet__cta syn-wallet__cta--uv"
            disabled={sendBusy || !wallet.provider}
            onClick={() => void onSend()}
          >
            {sendBusy ? "Waiting for wallet approval…" : "Review in wallet"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="page syn-wallet">
      <header className="syn-wallet__top">
        <div>
          <p className="syn-wallet__eyebrow">{SYN_WALLET_PRODUCT_NAME}</p>
          <p className="syn-wallet__addr" title={wallet.address}>
            {shortenAddress(wallet.address, 5)}
          </p>
          <p className="syn-wallet__muted">External · WalletConnect / Reown AppKit</p>
        </div>
        <div className="syn-wallet__top-actions">
          <button
            type="button"
            className="syn-wallet__icon-btn"
            disabled={wallet.busy}
            onClick={() => void wallet.switchWallet?.()}
            aria-label="Switch wallet"
            title="Switch or manage wallet"
          >
            ⇄
          </button>
          <button
            type="button"
            className="syn-wallet__icon-btn"
            disabled={wallet.busy}
            onClick={() => void wallet.refresh()}
            aria-label="Refresh"
          >
            ↻
          </button>
          <button
            type="button"
            className="syn-wallet__icon-btn"
            disabled={wallet.busy}
            onClick={() => void wallet.disconnect()}
            aria-label="Disconnect"
          >
            ⌀
          </button>
        </div>
      </header>

      <section className="syn-wallet__portfolio" aria-live="polite">
        <p className="syn-wallet__portfolio-label">Total SOL</p>
        <p className="syn-wallet__portfolio-value">
          {loading ? "…" : sol == null ? "—" : sol.toLocaleString(undefined, { maximumFractionDigits: 6 })}
          <span> SOL</span>
        </p>
        {portfolioUsd != null ? (
          <p className="syn-wallet__muted">
            ≈ ${portfolioUsd.toLocaleString(undefined, { maximumFractionDigits: 2 })} USD (SOL mark)
          </p>
        ) : null}
        {loadError ? <p className="syn-wallet__error">{loadError}</p> : null}
      </section>

      <nav className="syn-wallet__actions" aria-label="Wallet actions">
        <button type="button" className="syn-wallet__action" onClick={() => setPanel("receive")}>
          <span aria-hidden>↓</span>
          Receive
        </button>
        <button type="button" className="syn-wallet__action" onClick={() => setPanel("send")}>
          <span aria-hidden>↑</span>
          Send
        </button>
        {isTradingEnabled() ? (
          <Link className="syn-wallet__action" to={tradePath({ mint: JUPITER_SOL_MINT, side: "sell" })}>
            <span aria-hidden>⇄</span>
            Swap
          </Link>
        ) : (
          <button
            type="button"
            className="syn-wallet__action"
            onClick={() => window.open("https://jup.ag/swap/SOL-USDC", "_blank", "noopener,noreferrer")}
          >
            <span aria-hidden>⇄</span>
            Swap
          </button>
        )}
        <Link className="syn-wallet__action" to="/get-burnt">
          <span aria-hidden>×</span>
          Get Burnt
        </Link>
      </nav>

      <section className="syn-wallet__section">
        <div className="syn-wallet__section-head">
          <h2>Assets</h2>
          <span className="syn-wallet__muted">Read from chain · your wallet holds custody</span>
        </div>
        <ul className="syn-wallet__assets">
          <li className="syn-wallet__asset">
            <div>
              <p className="syn-wallet__asset-name">Solana</p>
              <p className="syn-wallet__muted">SOL</p>
            </div>
            <p className="syn-wallet__asset-bal">
              {sol == null ? "—" : sol.toLocaleString(undefined, { maximumFractionDigits: 4 })}
            </p>
          </li>
          {tokens.map((t) => (
            <li key={t.mint} className="syn-wallet__asset">
              <div>
                <p className="syn-wallet__asset-name">{shortenAddress(t.mint, 4)}</p>
                <p className="syn-wallet__muted">
                  SPL · <Link to={`/token/${encodeURIComponent(t.mint)}`}>Details</Link>
                  {" · "}
                  <Link to={`/?scan=${encodeURIComponent(t.mint)}`}>Scan</Link>
                </p>
              </div>
              <p className="syn-wallet__asset-bal">
                {(t.uiAmount ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 })}
              </p>
            </li>
          ))}
          {!loading && tokens.length === 0 ? (
            <li className="syn-wallet__empty">No SPL tokens above zero on this address.</li>
          ) : null}
        </ul>
      </section>

      <section className="syn-wallet__section">
        <div className="syn-wallet__section-head">
          <h2>Activity</h2>
        </div>
        <ul className="syn-wallet__activity">
          {activity.map((row) => (
            <li key={row.signature}>
              <a href={`https://solscan.io/tx/${row.signature}`} target="_blank" rel="noreferrer">
                {shortenAddress(row.signature, 6)}
              </a>
              <span className={row.err ? "syn-wallet__badge syn-wallet__badge--bad" : "syn-wallet__badge"}>
                {row.err ? "Failed" : "Confirmed"}
              </span>
            </li>
          ))}
          {!loading && activity.length === 0 ? (
            <li className="syn-wallet__empty">No recent transactions.</li>
          ) : null}
        </ul>
      </section>

      <MultiChainAlchemyPanel />

      <p className="syn-wallet__fine">
        Ask Hera to analyze this portfolio and flag suspicious tokens — she never signs and never moves funds. Supabase
        login and membership stay separate from wallet custody. Multi-chain EVM intel is Alchemy Token API via a
        server proxy (key never in the browser).
      </p>
    </div>
  );
}
