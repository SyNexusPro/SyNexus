import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { getAccessToken } from "../lib/authSession";

const STEPS = [
  "Meet Alexis",
  "Select platform",
  "Connect wallet / exchange",
  "Configure trading rules",
  "Review permissions & fees",
  "Test in simulation",
  "Live trading status (locked)",
] as const;

async function api(path: string, init?: RequestInit) {
  const token = await getAccessToken();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(path, { ...init, headers });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.error || `Request failed (${res.status})`));
  return json;
}

export function AlexisSetup() {
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [platform, setPlatform] = useState("simulate");
  const [wallet, setWallet] = useState("");
  const [maxTrade, setMaxTrade] = useState(0.25);
  const [maxCapitalPct, setMaxCapitalPct] = useState(10);
  const [simNote, setSimNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const persistStep = useCallback(async (next: number) => {
    setBusy(true);
    setError(null);
    try {
      await api("/api/alexis/config", {
        method: "POST",
        body: JSON.stringify({
          setupStep: next,
          mode: "paper",
          customerRules: {
            approvedPlatforms: [platform, "simulate"].filter((v, i, a) => a.indexOf(v) === i),
            maxInvestmentPerTradeSol: maxTrade,
            maxCapitalAllocationPct: maxCapitalPct,
            requireManualApproval: true,
            copyTradingEnabled: false,
          },
        }),
      });
      setStep(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save setup.");
    } finally {
      setBusy(false);
    }
  }, [platform, maxTrade, maxCapitalPct]);

  useEffect(() => {
    void (async () => {
      try {
        const data = await api("/api/alexis/session");
        const session = data.session as { setupStep?: number } | undefined;
        if (session?.setupStep) setStep(session.setupStep);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Sign in with Pantheon to meet Alexis.");
      }
    })();
  }, []);

  async function runSim(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSimNote(null);
    try {
      await api("/api/alexis/control", { method: "POST", body: JSON.stringify({ action: "start" }) });
      const out = await api("/api/alexis/screen", {
        method: "POST",
        body: JSON.stringify({
          mint: "So11111111111111111111111111111111111111112",
          amountSol: Math.min(maxTrade, 0.05),
          platformId: "simulate",
          symbol: "SOL",
        }),
      });
      setSimNote(String(out.detail || "Simulation recorded. This is not a live trade."));
    } catch (err) {
      setSimNote(err instanceof Error ? err.message : "Simulation blocked.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page alexis-page">
      <div className="alexis-sim-banner" role="status">
        SIMULATION MODE — Paper trading only. Live trading is locked and cannot activate on restart or deploy.
      </div>
      <section className="alexis-hero">
        <p className="alexis-eyebrow">Hera introduces · Titan AI · Pantheon included</p>
        <h1>Meet Alexis</h1>
        <p className="alexis-lede">
          I am Hera. Alexis is our independent Titan AI trading commander. She leads The Myrmidon Legion —
          specialized agents for recon, security, risk, and execution — and is included with The Pantheon at no
          extra bot fee. She never asks for seed phrases or private keys, and she never guarantees profits.
        </p>
        {error ? <p className="alexis-error">{error}</p> : null}
      </section>

      <ol className="alexis-setup-steps">
        {STEPS.map((label, i) => (
          <li key={label} className={step === i + 1 ? "is-active" : step > i + 1 ? "is-done" : ""}>
            <span>{i + 1}</span>
            {label}
          </li>
        ))}
      </ol>

      <div className="alexis-grid">
        <section className="alexis-panel alexis-panel--wide">
          {step === 1 ? (
            <>
              <h2>1. Meet Alexis</h2>
              <p className="alexis-muted">
                Alexis coordinates 100 existing specialist roles mapped into The Myrmidon Legion. Hera remains
                Titan AI lead. You keep custody of your funds.
              </p>
              <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(2)}>
                Continue
              </button>
            </>
          ) : null}

          {step === 2 ? (
            <>
              <h2>2. Select a supported platform</h2>
              <p className="alexis-muted">
                Live trading is only enabled where official automation is supported and approvals exist. Unverified
                integrations are never shown as operational.
              </p>
              <label className="alexis-form">
                Platform
                <select value={platform} onChange={(e) => setPlatform(e.target.value)}>
                  <option value="simulate">Titan Simulate (recommended first)</option>
                  <option value="jupiter">Jupiter (quote / wallet sign)</option>
                  <option value="raydium">Raydium (simulate / catalog)</option>
                  <option value="phantom">Phantom wallet connect</option>
                  <option value="coinbase">Coinbase Advanced (OAuth — live not enabled)</option>
                  <option value="kraken">Kraken (API-key limitation disclosed — live not enabled)</option>
                </select>
              </label>
              <div className="alexis-actions">
                <button className="syn-button syn-button--ghost" type="button" onClick={() => void persistStep(1)}>
                  Back
                </button>
                <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(3)}>
                  Continue
                </button>
              </div>
            </>
          ) : null}

          {step === 3 ? (
            <>
              <h2>3. Connect wallet or exchange</h2>
              <p className="alexis-muted">
                Connecting alone is not trading permission. Exchange keys, if ever used, must disable withdrawals.
              </p>
              <label className="alexis-form">
                Wallet address (optional now)
                <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="Solana address" />
              </label>
              <div className="alexis-actions">
                <Link className="syn-button syn-button--ghost" to="/wallet">
                  Open wallet connect
                </Link>
                <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(4)}>
                  Continue
                </button>
              </div>
            </>
          ) : null}

          {step === 4 ? (
            <>
              <h2>4. Configure trading rules</h2>
              <p className="alexis-muted">
                Hard capital ceiling remains 50% of wallet unless the owner changes system policy. You may choose
                stricter limits. Alexis cannot raise your risk without explicit authorization.
              </p>
              <form className="alexis-form">
                <label>
                  Max capital allocation %
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={maxCapitalPct}
                    onChange={(e) => setMaxCapitalPct(Number(e.target.value))}
                  />
                </label>
                <label>
                  Max investment per trade (SOL)
                  <input
                    type="number"
                    step="0.01"
                    value={maxTrade}
                    onChange={(e) => setMaxTrade(Number(e.target.value))}
                  />
                </label>
              </form>
              <div className="alexis-actions">
                <button className="syn-button syn-button--ghost" type="button" onClick={() => void persistStep(3)}>
                  Back
                </button>
                <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(5)}>
                  Continue
                </button>
              </div>
            </>
          ) : null}

          {step === 5 ? (
            <>
              <h2>5. Review permissions & estimated fees</h2>
              <p className="alexis-muted">
                Pantheon is $20/mo and includes Alexis — no separate bot subscription. Blockchain network fees and
                third-party venue fees still apply and cannot be rewritten by Alexis. If estimated fees exceed your
                limit, the trade is skipped with an explanation.
              </p>
              <ul className="alexis-history">
                <li>
                  <strong>Platform</strong>
                  <span>{platform}</span>
                </li>
                <li>
                  <strong>Capital %</strong>
                  <span>{maxCapitalPct}% (hard max 50%)</span>
                </li>
                <li>
                  <strong>Per-trade max</strong>
                  <span>{maxTrade} SOL</span>
                </li>
                <li>
                  <strong>Manual approval</strong>
                  <span>Required by default</span>
                </li>
              </ul>
              <div className="alexis-actions">
                <button className="syn-button syn-button--ghost" type="button" onClick={() => void persistStep(4)}>
                  Back
                </button>
                <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(6)}>
                  Continue to simulation
                </button>
              </div>
            </>
          ) : null}

          {step === 6 ? (
            <>
              <h2>6. Test in simulation mode</h2>
              <p className="alexis-muted">
                Simulation uses paper fills only. Results here are not live trading completions.
              </p>
              <form className="alexis-form" onSubmit={(e) => void runSim(e)}>
                <button className="syn-button" type="submit" disabled={busy}>
                  Run simulation screen
                </button>
              </form>
              {simNote ? <p className="alexis-screen-note">{simNote}</p> : null}
              <div className="alexis-actions">
                <button className="syn-button syn-button--ghost" type="button" onClick={() => void persistStep(5)}>
                  Back
                </button>
                <button className="syn-button" type="button" disabled={busy} onClick={() => void persistStep(7)}>
                  Continue
                </button>
              </div>
            </>
          ) : null}

          {step === 7 ? (
            <>
              <h2>7. Live trading status — locked</h2>
              <p className="alexis-live-gate">
                Live trading is not available. Olympus hard lockdown keeps all real purchases, sales, swaps, and
                copy trades disabled. Restarting or deploying SyNexus cannot arm live workers. Continue in
                simulation with paper balances only.
              </p>
              <div className="alexis-actions">
                <Link className="syn-button" to="/alexis">
                  Open Alexis Trading Center (simulation)
                </Link>
                <Link className="syn-button syn-button--ghost" to="/trading-gateway">
                  Trading Gateway
                </Link>
                <Link className="syn-button syn-button--ghost" to={SYNEXUS_PRICING_PATH}>
                  Pantheon ($20/mo includes Alexis)
                </Link>
              </div>
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}
