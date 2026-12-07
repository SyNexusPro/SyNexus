import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { getAccessToken } from "../lib/authSession";

type AlexisSession = {
  id: string;
  scope: "member" | "owner";
  status: "stopped" | "running" | "paused" | "emergency_stop";
  mode: "paper" | "approval" | "automated";
  risk: {
    budgetSol: number;
    maxLossSol: number;
    stopLossPct: number;
    takeProfitPct: number;
    maxTradesPerDay: number;
    maxOpenPositions: number;
    copyWallets: string[];
  };
  realizedPnlSol: number;
  openPnlSol: number;
  trades: Array<{
    id: string;
    at: string;
    side: string;
    symbol: string;
    amountSol: number;
    pnlSol: number;
    status: string;
    note: string;
  }>;
  lastRiskScreen: { at: string; mint: string; passed: boolean; detail: string } | null;
  engine: {
    name: string;
    parent: string;
    lead: string;
    liveEnabled: boolean;
    liveBlockedReason: string | null;
  };
};

type AlexisPayload = {
  included?: boolean;
  pantheon?: boolean;
  scope?: string;
  session?: AlexisSession;
  error?: string;
  security?: {
    storesSeeds: boolean;
    storesPrivateKeys: boolean;
    ownerIsolated: boolean;
    liveAutomatedTrading: boolean;
  };
};

async function alexisFetch(path: string, init?: RequestInit): Promise<AlexisPayload> {
  const token = await getAccessToken();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(path, { ...init, headers });
  const json = (await res.json().catch(() => ({}))) as AlexisPayload;
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

export function AlexisTradingCenter() {
  const [session, setSession] = useState<AlexisSession | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [mint, setMint] = useState("");
  const [walletsText, setWalletsText] = useState("");
  const [budgetSol, setBudgetSol] = useState(1);
  const [maxLossSol, setMaxLossSol] = useState(0.25);
  const [stopLossPct, setStopLossPct] = useState(12);
  const [takeProfitPct, setTakeProfitPct] = useState(25);
  const [mode, setMode] = useState<"paper" | "approval" | "automated">("paper");
  const [screenNote, setScreenNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const data = await alexisFetch("/api/alexis/session");
      if (data.session) {
        setSession(data.session);
        setMode(data.session.mode);
        setBudgetSol(data.session.risk.budgetSol);
        setMaxLossSol(data.session.risk.maxLossSol);
        setStopLossPct(data.session.risk.stopLossPct);
        setTakeProfitPct(data.session.risk.takeProfitPct);
        setWalletsText(data.session.risk.copyWallets.join("\n"));
      }
    } catch (err) {
      setSession(null);
      setError(err instanceof Error ? err.message : "Could not load Alexis.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const data = await alexisFetch("/api/alexis/config", {
        method: "POST",
        body: JSON.stringify({
          mode,
          risk: {
            budgetSol,
            maxLossSol,
            stopLossPct,
            takeProfitPct,
            copyWallets: walletsText
              .split(/[\n,]+/)
              .map((w) => w.trim())
              .filter(Boolean),
          },
        }),
      });
      if (data.session) setSession(data.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Alexis settings.");
    } finally {
      setBusy(false);
    }
  }

  async function control(action: "start" | "pause" | "emergency_stop" | "stop") {
    setBusy(true);
    setError(null);
    try {
      const data = await alexisFetch("/api/alexis/control", {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      if (data.session) setSession(data.session);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Control failed.");
    } finally {
      setBusy(false);
    }
  }

  async function runScreen(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setScreenNote(null);
    try {
      const data = await alexisFetch("/api/alexis/screen", {
        method: "POST",
        body: JSON.stringify({ mint, amountSol: Math.min(budgetSol, 0.05) }),
      });
      if (data.session) setSession(data.session);
      setScreenNote((data as { detail?: string }).detail || (data.error ?? null));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Risk screen failed.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !session) {
    return (
      <div className="page alexis-page">
        <section className="alexis-hero">
          <p className="alexis-eyebrow">Titan AI · Alexis</p>
          <h1>Alexis Trading Center</h1>
          <p className="alexis-lede">{error}</p>
          <div className="alexis-actions">
            <Link className="syn-button" to={SYNEXUS_PRICING_PATH}>
              Open Pantheon
            </Link>
            <Link className="syn-button syn-button--ghost" to="/academy">
              Learn with Hera
            </Link>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div className="page alexis-page">
      <div className="alexis-sim-banner" role="status">
        SIMULATION MODE — No real funds. Live trading hard-off. Pantheon $20/mo includes Alexis.
      </div>
      <section className="alexis-hero">
        <p className="alexis-eyebrow">Titan AI · Commander of the Myrmidon Legion</p>
        <h1>Alexis Trading Center</h1>
        <p className="alexis-lede">
          Alexis works under Hera inside Synexus Titan AI. Pantheon members get Alexis and the Titan AI Trading
          Gateway at no extra charge. She never asks for seed phrases or private keys.
        </p>
        <p className="alexis-muted">
          Venue discovery, SyNScan screening, and simulate-first routing live in the{" "}
          <Link to="/trading-gateway">Trading Gateway</Link>. New here?{" "}
          <Link to="/alexis/setup">Hera-guided setup</Link>.
        </p>
        <p className="alexis-muted">
          Alexis commands <strong>The Myrmidon Legion</strong> under Hera. Profits and win rates are never
          guaranteed. Performance below is paper/simulated only.
        </p>
        <p className="alexis-status">
          Status <strong>{session?.status ?? "…"}</strong>
          {" · "}
          Mode <strong>{session?.mode ?? "paper"}</strong>
          {" · "}
          Scope <strong>{session?.scope ?? "…"}</strong>
          {" · "}
          <span className="alexis-sim-pill">Simulation</span>
        </p>
        <p className="alexis-live-gate">
          {session?.engine.liveBlockedReason ||
            "Olympus lockdown: live trading stays off even if env flags are set."}
        </p>
      </section>

      <section className="alexis-controls" aria-label="Alexis controls">
        <button type="button" className="syn-button" disabled={busy} onClick={() => void control("start")}>
          Start
        </button>
        <button type="button" className="syn-button syn-button--ghost" disabled={busy} onClick={() => void control("pause")}>
          Pause
        </button>
        <button
          type="button"
          className="syn-button alexis-emergency"
          disabled={busy}
          onClick={() => void control("emergency_stop")}
        >
          Emergency Stop
        </button>
        <button type="button" className="syn-button syn-button--ghost" disabled={busy} onClick={() => void control("stop")}>
          Stop
        </button>
      </section>

      <div className="alexis-grid">
        <section className="alexis-panel">
          <h2>Performance</h2>
          <p>
            Realized P&amp;L <strong>{session?.realizedPnlSol?.toFixed(4) ?? "0"} SOL</strong>
          </p>
          <p>
            Open P&amp;L <strong>{session?.openPnlSol?.toFixed(4) ?? "0"} SOL</strong>
          </p>
          <p className="alexis-muted">
            Lead AI: {session?.engine.lead ?? "Hera"} · Engine: {session?.engine.parent ?? "Synexus Titan AI"}
          </p>
        </section>

        <section className="alexis-panel">
          <h2>Risk &amp; copy settings</h2>
          <form className="alexis-form" onSubmit={(e) => void saveConfig(e)}>
            <label>
              Mode
              <select value={mode} onChange={(e) => setMode(e.target.value as typeof mode)}>
                <option value="paper">Paper trading (simulation)</option>
                <option value="approval">Approval-based (no broadcast)</option>
                <option value="automated">Automated — coerced to paper (live locked)</option>
              </select>
            </label>
            <label>
              Budget (SOL)
              <input type="number" step="0.01" min="0.01" value={budgetSol} onChange={(e) => setBudgetSol(Number(e.target.value))} />
            </label>
            <label>
              Max loss (SOL)
              <input type="number" step="0.01" min="0.01" value={maxLossSol} onChange={(e) => setMaxLossSol(Number(e.target.value))} />
            </label>
            <label>
              Stop-loss %
              <input type="number" step="1" min="1" value={stopLossPct} onChange={(e) => setStopLossPct(Number(e.target.value))} />
            </label>
            <label>
              Take-profit %
              <input type="number" step="1" min="1" value={takeProfitPct} onChange={(e) => setTakeProfitPct(Number(e.target.value))} />
            </label>
            <label>
              Copy traders (one wallet per line)
              <textarea rows={4} value={walletsText} onChange={(e) => setWalletsText(e.target.value)} placeholder="Solana wallet addresses" />
            </label>
            <button type="submit" className="syn-button" disabled={busy}>
              Save settings
            </button>
          </form>
        </section>

        <section className="alexis-panel">
          <h2>Risk screen before trade</h2>
          <p className="alexis-muted">Required before Alexis proposes a fill. Links with SyNScan discipline.</p>
          <form className="alexis-form" onSubmit={(e) => void runScreen(e)}>
            <label>
              Mint
              <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Solana token mint" required />
            </label>
            <button type="submit" className="syn-button" disabled={busy}>
              Screen mint
            </button>
          </form>
          {screenNote ? <p className="alexis-screen-note">{screenNote}</p> : null}
          {session?.lastRiskScreen ? (
            <p className="alexis-muted">
              Last screen: {session.lastRiskScreen.passed ? "passed" : "blocked"} · {session.lastRiskScreen.mint.slice(0, 8)}…
            </p>
          ) : null}
          <Link className="syn-button syn-button--ghost" to="/#synscan">
            Open SyNScan
          </Link>
        </section>

        <section className="alexis-panel alexis-panel--wide">
          <h2>Trading history</h2>
          {!session?.trades?.length ? (
            <p className="alexis-muted">No fills yet. Paper and approval modes record history here.</p>
          ) : (
            <ul className="alexis-history">
              {session.trades.map((trade) => (
                <li key={trade.id}>
                  <strong>
                    {trade.side.toUpperCase()} {trade.symbol}
                  </strong>{" "}
                  · {trade.amountSol} SOL · PnL {trade.pnlSol} · {trade.status}
                  <span>{trade.note}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="alexis-foot">
        <Link className="syn-button syn-button--ghost" to="/academy">
          Hera teaches Alexis in CrYpt Academy
        </Link>
        <Link className="syn-button syn-button--ghost" to="/wallet">
          Connect wallet
        </Link>
        {error ? <p className="alexis-error">{error}</p> : null}
      </section>
    </div>
  );
}
