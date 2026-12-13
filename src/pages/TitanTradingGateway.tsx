import { FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { SYNEXUS_PRICING_PATH } from "../config/proPricing";
import { getAccessToken } from "../lib/authSession";

type CatalogRow = {
  id: string;
  name: string;
  kind: string;
  networks: string[];
  authModel: string;
  authLimitation: string | null;
  feeDisclosure: string;
  docsUrl: string;
  armed: boolean;
};

type HealthRow = {
  adapterId: string;
  status: string;
  detail: string;
  latencyMs: number | null;
};

type MemberAuth = {
  walletAddress: string | null;
  tradingAuthorized: boolean;
  expiresAt: string | null;
  emergencyStop: boolean;
  preferences: {
    preferredVenues: string[];
    maxSlippageBps: number;
    dailyLossLimitSol: number;
    maxTradeSol: number;
  };
};

type GatewayPayload = {
  name?: string;
  includedWithPantheon?: boolean;
  separateBotSubscription?: boolean;
  liveEnabled?: boolean;
  liveBlockedReason?: string | null;
  feeDisclosure?: string;
  catalog?: CatalogRow[];
  health?: HealthRow[];
  docs?: Array<{ adapterId: string; docsUrl: string; authLimitation: string | null }>;
  memberAuth?: MemberAuth;
  error?: string;
  custody?: { storesSeeds: boolean; storesPrivateKeys: boolean; walletConnectIsNotTradeAuth: boolean };
};

async function gatewayFetch(path: string, init?: RequestInit): Promise<Record<string, unknown>> {
  const token = await getAccessToken();
  const headers = new Headers(init?.headers);
  headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const res = await fetch(path, { ...init, headers });
  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new Error(String(json.error || `Request failed (${res.status})`));
  return json;
}

export function TitanTradingGateway() {
  const [data, setData] = useState<GatewayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [wallet, setWallet] = useState("");
  const [mint, setMint] = useState("");
  const [simNote, setSimNote] = useState<string | null>(null);
  const [compareNote, setCompareNote] = useState<string | null>(null);
  const [maxTradeSol, setMaxTradeSol] = useState(0.5);
  const [dailyLoss, setDailyLoss] = useState(0.25);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const json = (await gatewayFetch("/api/trading-gateway/status")) as GatewayPayload;
      setData(json);
      if (json.memberAuth?.walletAddress) setWallet(json.memberAuth.walletAddress);
      if (json.memberAuth?.preferences) {
        setMaxTradeSol(json.memberAuth.preferences.maxTradeSol);
        setDailyLoss(json.memberAuth.preferences.dailyLossLimitSol);
      }
    } catch (err) {
      setData(null);
      setError(err instanceof Error ? err.message : "Could not load Trading Gateway.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  async function authorize(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await gatewayFetch("/api/trading-gateway/auth", {
        method: "POST",
        body: JSON.stringify({
          action: "authorize",
          walletAddress: wallet.trim(),
          preferences: {
            preferredVenues: ["jupiter", "simulate"],
            maxTradeSol,
            dailyLossLimitSol: dailyLoss,
            maxSlippageBps: 50,
          },
        }),
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authorize failed.");
    } finally {
      setBusy(false);
    }
  }

  async function revoke() {
    setBusy(true);
    try {
      await gatewayFetch("/api/trading-gateway/auth", {
        method: "POST",
        body: JSON.stringify({ action: "revoke" }),
      });
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revoke failed.");
    } finally {
      setBusy(false);
    }
  }

  async function simulate(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setSimNote(null);
    try {
      const out = await gatewayFetch("/api/trading-gateway/simulate", {
        method: "POST",
        body: JSON.stringify({
          adapterId: "simulate",
          outputMint: mint.trim(),
          amount: "0.05",
          paperPractice: true,
          side: "buy",
        }),
      });
      const result = out.result as { note?: string; estimatedOut?: string; fillId?: string } | undefined;
      setSimNote(
        result
          ? `${result.note || "Simulated."} Est. out ${result.estimatedOut ?? "n/a"} · ${result.fillId || ""}`
          : "Simulation complete.",
      );
    } catch (err) {
      setSimNote(err instanceof Error ? err.message : "Simulation blocked.");
    } finally {
      setBusy(false);
    }
  }

  async function compare() {
    setBusy(true);
    setCompareNote(null);
    try {
      const out = await gatewayFetch("/api/trading-gateway/compare", {
        method: "POST",
        body: JSON.stringify({
          inputMint: "So11111111111111111111111111111111111111112",
          outputMint: mint.trim(),
          amount: "1000000",
        }),
      });
      const routes = Array.isArray(out.routes) ? out.routes : [];
      setCompareNote(
        routes.length
          ? routes
              .map((r) => {
                const row = r as { adapterId?: string; note?: string; outAmount?: string | null };
                return `${row.adapterId}: ${row.outAmount ?? "n/a"} — ${row.note || ""}`;
              })
              .join("\n")
          : String(out.note || "No routes."),
      );
    } catch (err) {
      setCompareNote(err instanceof Error ? err.message : "Compare failed.");
    } finally {
      setBusy(false);
    }
  }

  if (error && !data) {
    return (
      <div className="page alexis-page titan-gateway-page">
        <section className="alexis-hero">
          <p className="alexis-eyebrow">Titan AI · Trading Gateway</p>
          <h1>Titan AI Trading Gateway</h1>
          <p className="alexis-lede">{error}</p>
          <div className="alexis-actions">
            <Link className="syn-button" to={SYNEXUS_PRICING_PATH}>
              Pantheon membership
            </Link>
            <Link className="syn-button syn-button--ghost" to="/alexis">
              Alexis
            </Link>
          </div>
        </section>
      </div>
    );
  }

  const auth = data?.memberAuth;

  return (
    <div className="page alexis-page titan-gateway-page">
      <section className="alexis-hero">
        <p className="alexis-eyebrow">Titan AI · shared by Hera & Alexis</p>
        <h1>Titan AI Trading Gateway</h1>
        <p className="alexis-lede">
          Universal venue connectivity for Pantheon members — no separate bot subscription, no seed phrases,
          simulate-first by default.
        </p>
        <p className="alexis-status">
          {data?.liveEnabled ? "Live gateway armed" : "Live execution off"} ·{" "}
          {busy ? "Updating…" : "Ready"}
        </p>
        {data?.liveBlockedReason ? <p className="alexis-live-gate">{data.liveBlockedReason}</p> : null}
        <p className="alexis-muted">{data?.feeDisclosure}</p>
        <div className="alexis-actions">
          <Link className="syn-button" to="/alexis">
            Open Alexis
          </Link>
          <Link className="syn-button syn-button--ghost" to="/wallet">
            Connect wallet
          </Link>
          <Link className="syn-button syn-button--ghost" to="/academy">
            Hera Academy
          </Link>
        </div>
      </section>

      <div className="alexis-grid">
        <section className="alexis-panel">
          <h2>Trading authorization</h2>
          <p className="alexis-muted">
            Connecting a wallet is not permission to trade. Authorize limited, revocable permissions after you
            set limits. SyNexus never asks for recovery phrases or private keys.
          </p>
          <form className="alexis-form" onSubmit={(e) => void authorize(e)}>
            <label>
              Wallet address
              <input value={wallet} onChange={(e) => setWallet(e.target.value)} placeholder="Your Solana address" />
            </label>
            <label>
              Max trade (SOL)
              <input
                type="number"
                step="0.01"
                value={maxTradeSol}
                onChange={(e) => setMaxTradeSol(Number(e.target.value))}
              />
            </label>
            <label>
              Daily loss limit (SOL)
              <input
                type="number"
                step="0.01"
                value={dailyLoss}
                onChange={(e) => setDailyLoss(Number(e.target.value))}
              />
            </label>
            <div className="alexis-actions">
              <button className="syn-button" type="submit" disabled={busy}>
                Authorize trading
              </button>
              <button className="syn-button syn-button--ghost alexis-emergency" type="button" onClick={() => void revoke()}>
                Revoke / emergency stop
              </button>
            </div>
          </form>
          <p className="alexis-status">
            Auth: {auth?.tradingAuthorized ? "authorized" : "not authorized"}
            {auth?.expiresAt ? ` · expires ${new Date(auth.expiresAt).toLocaleString()}` : ""}
            {auth?.emergencyStop ? " · emergency stop on" : ""}
          </p>
        </section>

        <section className="alexis-panel">
          <h2>Simulate & compare</h2>
          <p className="alexis-muted">SyNScan screens buys before simulation. Real-money execution stays gated.</p>
          <form className="alexis-form" onSubmit={(e) => void simulate(e)}>
            <label>
              Token mint
              <input value={mint} onChange={(e) => setMint(e.target.value)} placeholder="Solana mint" required />
            </label>
            <div className="alexis-actions">
              <button className="syn-button" type="submit" disabled={busy}>
                Run simulation
              </button>
              <button
                className="syn-button syn-button--ghost"
                type="button"
                disabled={busy}
                onClick={() => void compare()}
              >
                Compare venues
              </button>
            </div>
          </form>
          {simNote ? <p className="alexis-screen-note">{simNote}</p> : null}
          {compareNote ? <pre className="titan-gateway-pre">{compareNote}</pre> : null}
        </section>

        <section className="alexis-panel alexis-panel--wide">
          <h2>Supported venues</h2>
          <ul className="alexis-history">
            {(data?.catalog || []).map((row) => {
              const health = data?.health?.find((h) => h.adapterId === row.id);
              return (
                <li key={row.id}>
                  <strong>
                    {row.name} · {row.kind}
                  </strong>
                  <span>
                    {row.networks.join(", ")} · auth {row.authModel} · {health?.status || "unknown"}
                    {row.armed ? " · owner-armed" : " · unarmed"}
                  </span>
                  <span>{row.feeDisclosure}</span>
                  {row.authLimitation ? <span className="alexis-live-gate">{row.authLimitation}</span> : null}
                  <span>
                    <a href={row.docsUrl} target="_blank" rel="noreferrer">
                      Official docs
                    </a>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      <p className="alexis-muted alexis-foot">
        Included with The Pantheon ($20/mo). Owner trading systems stay isolated.{" "}
        <Link to="/alexis">Continue with Alexis</Link>.
      </p>
    </div>
  );
}
