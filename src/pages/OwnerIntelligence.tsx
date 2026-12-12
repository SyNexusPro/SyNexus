import { useCallback, useEffect, useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { getAccessToken } from "../lib/authSession";
import { hasStoredOwnerGrant, OWNER_ACCESS_CHANGED } from "../lib/ownerAccess";
import { isOwnerScreen } from "../lib/ownerScreen";
import { supabase } from "../lib/supabaseClient";

type Snapshot = {
  hera: { role: string; oversight: string };
  alexis: { role: string; simulationOnly: boolean; liveExecutionHardOff: boolean; policyVersion: string; monitoring: Array<{ decisionId: string | null; mint: unknown; chain: unknown; at: string }> };
  pipeline: {
    opportunities: number;
    rejections: Array<{ decisionId: string | null; reason: unknown; at: string; kind: string }>;
    approvals: number;
    securityWarnings: number;
    pendingReservations: number;
    transactionAttempts: number;
  };
  providers: Array<{ id: string; upstream: string; configured: boolean; status: string; detail: string; checkedAt: string | null }>;
  freeze: { frozen: boolean; reasons: string[] };
  performance: { simulatedCount: number; walletCount: number; disclaimer: string };
  journal: { entries: number; integrity: boolean };
  baseline: { branch: string; tag: string; forwardOnly: boolean; productionDeployed: boolean };
  monitor?: { running: boolean; cycles: number; lastCycleAt: string | null; lastError: string | null };
  sharedIntelligence?: Array<{ chain: string; mint: string; symbol: string | null; observedAt: string; signals: string[]; missingMarketData: boolean; inactiveMarket: boolean }>;
  positions?: Array<{ id: string; mint: string; status: string; amountSol: number }>;
  operator?: Array<{ submissionId: string; decisionId: string; mint: string; simulated: boolean }>;
  version: string;
};

export function OwnerIntelligence() {
  const [owner, setOwner] = useState(() => hasStoredOwnerGrant());
  const [signedIn, setSignedIn] = useState<boolean | null>(null);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [message, setMessage] = useState("");

  const act = useCallback(async (action: string) => {
    const token = await getAccessToken();
    if (!token) return;
    const response = await fetch("/api/owner/intelligence", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    if (!response.ok) {
      setMessage("Intelligence status is available only to the signed-in owner account.");
      return;
    }
    const body = (await response.json()) as { snapshot?: Snapshot };
    setSnapshot(body.snapshot ?? null);
    setMessage("");
  }, []);

  const load = useCallback(async (probe: boolean) => {
    const token = await getAccessToken();
    if (!token) return;
    const response = await fetch(`/api/owner/intelligence${probe ? "?probe=1" : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) {
      setMessage("Intelligence status is available only to the signed-in owner account.");
      return;
    }
    const body = (await response.json()) as { snapshot?: Snapshot };
    setSnapshot(body.snapshot ?? null);
    setMessage("");
  }, []);

  useEffect(() => {
    const sync = () => setOwner(hasStoredOwnerGrant());
    window.addEventListener(OWNER_ACCESS_CHANGED, sync);
    return () => window.removeEventListener(OWNER_ACCESS_CHANGED, sync);
  }, []);

  useEffect(() => {
    if (!owner) return;
    let alive = true;
    void (async () => {
      const session = supabase ? (await supabase.auth.getSession()).data.session : null;
      if (!alive) return;
      setSignedIn(Boolean(session));
      if (session) await load(false);
    })();
    return () => {
      alive = false;
    };
  }, [load, owner]);

  if (!owner) return <Navigate to="/" replace />;
  if (signedIn === false) return <Navigate to={isOwnerScreen() ? "/god" : "/"} replace />;

  return (
    <section className="page page--command" style={{ color: "#fff", background: "#000" }}>
      <p style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Owner only</p>
      <h1>Titan intelligence</h1>
      <p>Recorded system data. Simulated results are separate from wallet performance.</p>
      {message ? <p>{message}</p> : null}
      <p>
        <button type="button" onClick={() => void load(true)} style={{ color: "#fff", background: "#8B00FF", border: 0, padding: "8px 12px" }}>
          Refresh provider health
        </button>{" "}
        <button type="button" onClick={() => void act("scan_once")} style={{ color: "#fff", background: "#8B00FF", border: 0, padding: "8px 12px" }}>
          Scan watched markets
        </button>{" "}
        <button type="button" onClick={() => void act("start_monitor")} style={{ color: "#fff", background: "#8B00FF", border: 0, padding: "8px 12px" }}>
          Start Spotter monitor
        </button>{" "}
        <button type="button" onClick={() => void act("stop_monitor")} style={{ color: "#fff", background: "#8B00FF", border: 0, padding: "8px 12px" }}>
          Stop Spotter monitor
        </button>
      </p>
      {snapshot ? (
        <>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Hera</h2>
            <p>{snapshot.hera.oversight}</p>
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Alexis</h2>
            <p>
              {snapshot.alexis.role}. Simulation only: {snapshot.alexis.simulationOnly ? "yes" : "no"}. Live execution hard-off:{" "}
              {snapshot.alexis.liveExecutionHardOff ? "yes" : "no"}. Policy {snapshot.alexis.policyVersion}.
            </p>
            <p>Monitoring: {snapshot.alexis.monitoring.length ? snapshot.alexis.monitoring.map((row) => `${String(row.chain)} ${String(row.mint)}`).join(", ") : "No recorded opportunities in this process."}</p>
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Spotter monitor</h2>
            <p>
              Running: {snapshot.monitor?.running ? "yes" : "no"}. Cycles: {snapshot.monitor?.cycles ?? 0}.
              Last cycle: {snapshot.monitor?.lastCycleAt ?? "none"}.
            </p>
            {snapshot.sharedIntelligence?.length ? (
              <ul>
                {snapshot.sharedIntelligence.map((row) => (
                  <li key={`${row.chain}-${row.mint}`}>
                    {row.symbol ?? row.mint}: {row.signals.join(" ")}
                    {row.missingMarketData ? " Market data is missing." : ""}
                    {row.inactiveMarket ? " Market is inactive." : ""}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No shared market snapshot has been recorded in this process.</p>
            )}
            <p>Paper positions: {snapshot.positions?.length ?? 0}. Simulated operator submissions: {snapshot.operator?.length ?? 0}.</p>
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Five-agent pipeline</h2>
            <p>Opportunities: {snapshot.pipeline.opportunities}. Approvals: {snapshot.pipeline.approvals}. Security warnings: {snapshot.pipeline.securityWarnings}.</p>
            <p>Pending reservations: {snapshot.pipeline.pendingReservations}. Transaction attempts: {snapshot.pipeline.transactionAttempts}.</p>
            {snapshot.pipeline.rejections.length ? (
              <ul>
                {snapshot.pipeline.rejections.slice(-20).map((row) => (
                  <li key={`${row.at}-${row.decisionId}`}>
                    {row.kind}: {typeof row.reason === "string" ? row.reason : JSON.stringify(row.reason)}
                  </li>
                ))}
              </ul>
            ) : (
              <p>No recorded rejections in this process.</p>
            )}
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>API health</h2>
            <ul>
              {snapshot.providers.map((row) => (
                <li key={row.upstream}>
                  {row.id}: {row.status}. {row.detail}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Risk and performance</h2>
            <p>Freeze: {snapshot.freeze.frozen ? snapshot.freeze.reasons.join(", ") : "not frozen"}.</p>
            <p>
              Simulated outcomes: {snapshot.performance.simulatedCount}. Verified wallet outcomes: {snapshot.performance.walletCount}.
            </p>
            <p>{snapshot.performance.disclaimer}</p>
            <p>Portfolio exposure is taken from recorded reservations. No live balance is invented when accounting data is absent.</p>
          </section>
          <section>
            <h2 style={{ color: "var(--syn-ultraviolet, #8B00FF)" }}>Baseline protection</h2>
            <p>
              Version {snapshot.version}. Branch {snapshot.baseline.branch}. Tag {snapshot.baseline.tag}. Forward-only:{" "}
              {snapshot.baseline.forwardOnly ? "yes" : "no"}. Production deployed from this upgrade: {snapshot.baseline.productionDeployed ? "yes" : "no"}.
            </p>
            <p>Journal entries: {snapshot.journal.entries}. Integrity: {snapshot.journal.integrity ? "intact" : "broken"}.</p>
          </section>
        </>
      ) : (
        <p>Loading recorded intelligence.</p>
      )}
      <p>
        <Link to="/owner/integrations">Integrations</Link>
        {" · "}
        <Link to="/owner/olympus">Olympus</Link>
        {" · "}
        <Link to="/owner/hera">Hera</Link>
      </p>
    </section>
  );
}
