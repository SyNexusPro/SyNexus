import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import { Browser } from "@capacitor/browser";
import { SYN_WALLET_DEV_PATH } from "../config/connectWallet";
import { useSynWallet } from "../context/SynWalletContext";
import { SYN_WALLET_PRODUCT_NAME, SYN_WALLET_TAGLINE } from "../config/synWallet";
import { shortenAddress } from "../lib/synWallet/crypto";
import {
  fetchRecentSignatures,
  fetchSolBalance,
  fetchTokenBalances,
  jupiterSwapUrl,
  sendSolTransfer,
  type SynTokenBalance,
} from "../lib/synWallet/chain";

/** Seed create/import is disabled — public SyN Wallet is Reown AppKit only. */
function SetupFlow() {
  const { hasVault } = useSynWallet();

  return (
    <div className="syn-wallet syn-wallet--setup">
      <header className="syn-wallet__hero">
        <p className="syn-wallet__eyebrow">{SYN_WALLET_PRODUCT_NAME}</p>
        <h1 className="syn-wallet__title">External wallets only</h1>
        <p className="syn-wallet__lede">
          Creating or importing a recovery phrase inside SyNexus is disabled. Connect Phantom, Solflare, Jupiter Mobile,
          or another WalletConnect wallet on the public SyN Wallet desk.
        </p>
      </header>
      <div className="syn-wallet__stack">
        {hasVault ? (
          <p className="syn-wallet__warn" role="status">
            A local encrypted vault still exists on this device. SyNexus did not wipe it. If it holds funds, unlock only
            to copy your recovery phrase into a proper wallet app, then wipe from Settings. Do not create new vaults.
          </p>
        ) : null}
        <Link className="syn-wallet__cta syn-wallet__cta--uv" to="/wallet">
          Open SyN Wallet (WalletConnect)
        </Link>
        <p className="syn-wallet__fine">
          Migration: export any local vault mnemonic offline → import into Phantom/Solflare → verify balances → wipe the
          local vault. SyNexus never holds those keys on servers.
        </p>
      </div>
    </div>
  );
}

function UnlockGate({ children }: { children: React.ReactNode }) {
  const { ready, hasVault, unlocked, unlock } = useSynWallet();
  const [pin, setPin] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!ready) {
    return (
      <div className="syn-wallet syn-wallet--center">
        <p className="syn-wallet__muted">Opening {SYN_WALLET_PRODUCT_NAME}…</p>
      </div>
    );
  }
  if (!hasVault) return <Navigate to={`${SYN_WALLET_DEV_PATH}/setup`} replace />;
  if (unlocked) return <>{children}</>;

  return (
    <div className="syn-wallet syn-wallet--unlock">
      <header className="syn-wallet__hero">
        <p className="syn-wallet__eyebrow">{SYN_WALLET_PRODUCT_NAME}</p>
        <h1 className="syn-wallet__title">Welcome back</h1>
        <p className="syn-wallet__lede">{SYN_WALLET_TAGLINE}</p>
      </header>
      <form
        className="syn-wallet__stack"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          void unlock(pin)
            .catch((err) => setError(err instanceof Error ? err.message : "Unlock failed."))
            .finally(() => setBusy(false));
        }}
      >
        <label className="syn-wallet__field">
          <span>PIN</span>
          <input
            type="password"
            inputMode="numeric"
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 12))}
            autoComplete="current-password"
            autoFocus
          />
        </label>
        {error ? <p className="syn-wallet__error">{error}</p> : null}
        <button type="submit" className="syn-wallet__cta" disabled={busy || pin.length < 6}>
          {busy ? "Unlocking…" : "Unlock"}
        </button>
      </form>
    </div>
  );
}

function WalletHome() {
  const { publicKey, lock } = useSynWallet();
  const [sol, setSol] = useState<number | null>(null);
  const [tokens, setTokens] = useState<SynTokenBalance[]>([]);
  const [activity, setActivity] = useState<{ signature: string; err: unknown }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!publicKey) return;
    let cancelled = false;
    void (async () => {
      setLoading(true);
      setError(null);
      try {
        const [bal, toks, sigs] = await Promise.all([
          fetchSolBalance(publicKey),
          fetchTokenBalances(publicKey).catch(() => [] as SynTokenBalance[]),
          fetchRecentSignatures(publicKey, 8).catch(() => []),
        ]);
        if (cancelled) return;
        setSol(bal.sol);
        setTokens(toks.slice(0, 20));
        setActivity(sigs.map((s) => ({ signature: s.signature, err: s.err })));
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not load balances.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [publicKey]);

  async function openSwap() {
    const url = jupiterSwapUrl();
    if (Capacitor.isNativePlatform()) {
      await Browser.open({ url });
    } else {
      window.open(url, "_blank", "noopener,noreferrer");
    }
  }

  return (
    <div className="syn-wallet">
      <header className="syn-wallet__top">
        <div>
          <p className="syn-wallet__eyebrow">{SYN_WALLET_PRODUCT_NAME}</p>
          <p className="syn-wallet__addr" title={publicKey ?? undefined}>
            {publicKey ? shortenAddress(publicKey, 5) : "—"}
          </p>
        </div>
        <div className="syn-wallet__top-actions">
          <Link to={`${SYN_WALLET_DEV_PATH}/settings`} className="syn-wallet__icon-btn" aria-label="Settings">
            ⚙
          </Link>
          <button type="button" className="syn-wallet__icon-btn" onClick={lock} aria-label="Lock">
            🔒
          </button>
        </div>
      </header>

      <section className="syn-wallet__portfolio" aria-live="polite">
        <p className="syn-wallet__portfolio-label">Total SOL</p>
        <p className="syn-wallet__portfolio-value">
          {loading ? "…" : sol == null ? "—" : sol.toLocaleString(undefined, { maximumFractionDigits: 6 })}
          <span> SOL</span>
        </p>
        {error ? <p className="syn-wallet__error">{error}</p> : null}
      </section>

      <nav className="syn-wallet__actions" aria-label="Wallet actions">
        <Link className="syn-wallet__action" to={`${SYN_WALLET_DEV_PATH}/receive`}>
          <span aria-hidden>↓</span>
          Receive
        </Link>
        <Link className="syn-wallet__action" to={`${SYN_WALLET_DEV_PATH}/send`}>
          <span aria-hidden>↑</span>
          Send
        </Link>
        <button type="button" className="syn-wallet__action" onClick={() => void openSwap()}>
          <span aria-hidden>⇄</span>
          Swap
        </button>
        <Link className="syn-wallet__action" to="/?scan=">
          <span aria-hidden>◎</span>
          Scan
        </Link>
      </nav>

      <section className="syn-wallet__section">
        <div className="syn-wallet__section-head">
          <h2>Assets</h2>
          <span className="syn-wallet__muted">Robinhood-simple · Phantom-deep</span>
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
                <p className="syn-wallet__muted">SPL</p>
              </div>
              <p className="syn-wallet__asset-bal">
                {(t.uiAmount ?? 0).toLocaleString(undefined, { maximumFractionDigits: 4 })}
              </p>
            </li>
          ))}
          {!loading && tokens.length === 0 ? (
            <li className="syn-wallet__empty">No SPL tokens yet — receive or swap to get started.</li>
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
              <a
                href={`https://solscan.io/tx/${row.signature}`}
                target="_blank"
                rel="noreferrer"
              >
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
    </div>
  );
}

function ReceiveView() {
  const { publicKey } = useSynWallet();
  const [copied, setCopied] = useState(false);

  async function copy() {
    if (!publicKey) return;
    await navigator.clipboard.writeText(publicKey);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="syn-wallet">
      <Link to={SYN_WALLET_DEV_PATH} className="syn-wallet__back">
        ← Back
      </Link>
      <header className="syn-wallet__hero">
        <h1 className="syn-wallet__title">Receive</h1>
        <p className="syn-wallet__lede">Share your Solana address. Only send SOL / SPL on Solana mainnet.</p>
      </header>
      <div className="syn-wallet__receive-box">
        <p className="syn-wallet__receive-addr">{publicKey}</p>
        <button type="button" className="syn-wallet__cta" onClick={() => void copy()}>
          {copied ? "Copied" : "Copy address"}
        </button>
      </div>
    </div>
  );
}

function SendView() {
  const { keypair } = useSynWallet();
  const navigate = useNavigate();
  const [to, setTo] = useState("");
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sig, setSig] = useState<string | null>(null);

  async function onSend() {
    if (!keypair) return;
    setBusy(true);
    setError(null);
    setSig(null);
    try {
      const signature = await sendSolTransfer(keypair, to, Number(amount));
      setSig(signature);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Send failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="syn-wallet">
      <Link to={SYN_WALLET_DEV_PATH} className="syn-wallet__back">
        ← Back
      </Link>
      <header className="syn-wallet__hero">
        <h1 className="syn-wallet__title">Send SOL</h1>
        <p className="syn-wallet__lede">Coinbase-style review: double-check the address before you sign.</p>
      </header>
      <div className="syn-wallet__stack">
        <label className="syn-wallet__field">
          <span>To address</span>
          <input value={to} onChange={(e) => setTo(e.target.value)} spellCheck={false} autoComplete="off" />
        </label>
        <label className="syn-wallet__field">
          <span>Amount (SOL)</span>
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            inputMode="decimal"
            placeholder="0.00"
          />
        </label>
        {error ? <p className="syn-wallet__error">{error}</p> : null}
        {sig ? (
          <p className="syn-wallet__ok">
            Sent.{" "}
            <a href={`https://solscan.io/tx/${sig}`} target="_blank" rel="noreferrer">
              View on Solscan
            </a>
          </p>
        ) : null}
        <button type="button" className="syn-wallet__cta" disabled={busy} onClick={() => void onSend()}>
          {busy ? "Sending…" : "Send"}
        </button>
        {sig ? (
          <button type="button" className="syn-wallet__linkish" onClick={() => navigate(SYN_WALLET_DEV_PATH)}>
            Done
          </button>
        ) : null}
      </div>
    </div>
  );
}

function SettingsView() {
  const { publicKey, lock, wipe } = useSynWallet();
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState("");

  return (
    <div className="syn-wallet">
      <Link to={SYN_WALLET_DEV_PATH} className="syn-wallet__back">
        ← Back
      </Link>
      <header className="syn-wallet__hero">
        <h1 className="syn-wallet__title">Security</h1>
        <p className="syn-wallet__lede">Coinbase Wallet habits: lock often, never share your phrase.</p>
      </header>
      <div className="syn-wallet__stack">
        <p className="syn-wallet__muted">Address</p>
        <p className="syn-wallet__receive-addr">{publicKey}</p>
        <button type="button" className="syn-wallet__cta syn-wallet__cta--ghost" onClick={lock}>
          Lock wallet
        </button>
        <label className="syn-wallet__field">
          <span>Type DELETE to wipe this device wallet</span>
          <input value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
        </label>
        <button
          type="button"
          className="syn-wallet__cta syn-wallet__cta--danger"
          disabled={confirm !== "DELETE"}
          onClick={() => {
            void wipe().then(() => navigate(`${SYN_WALLET_DEV_PATH}/setup`, { replace: true }));
          }}
        >
          Wipe local wallet
        </button>
        <p className="syn-wallet__fine">
          Wiping removes encrypted keys from this device only. Your on-chain funds stay if you still have the
          recovery phrase.
        </p>
      </div>
    </div>
  );
}

export function SynWalletPage() {
  return (
    <Routes>
      <Route path="setup" element={<SetupFlow />} />
      <Route
        path="receive"
        element={
          <UnlockGate>
            <ReceiveView />
          </UnlockGate>
        }
      />
      <Route
        path="send"
        element={
          <UnlockGate>
            <SendView />
          </UnlockGate>
        }
      />
      <Route
        path="settings"
        element={
          <UnlockGate>
            <SettingsView />
          </UnlockGate>
        }
      />
      <Route
        index
        element={
          <UnlockGate>
            <WalletHome />
          </UnlockGate>
        }
      />
      <Route path="*" element={<Navigate to={SYN_WALLET_DEV_PATH} replace />} />
    </Routes>
  );
}
