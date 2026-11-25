import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getAccessToken } from "../../lib/authSession";
import {
  decideDeveloperProposal,
  fetchDeveloperProposals,
  fetchDeveloperReport,
  type DeveloperProposal,
} from "../../lib/heraDeveloper";
import { fetchOwnerBrief } from "../../lib/ownerBriefing";

type Props = {
  open: boolean;
  onAsk: (text: string) => void;
  onCloseDesk: () => void;
  onMic: () => void;
  onSpeak?: (text: string) => void;
  onMessage?: (text: string) => void;
};

type OlympusSnap = {
  halted?: boolean;
  available?: boolean;
  seats?: number;
  tasks?: { id: string; title: string; status: string; requiresApproval: boolean }[];
};

export function OwnerCommandDesk({ open, onAsk, onCloseDesk, onMic, onSpeak, onMessage }: Props) {
  const [proposals, setProposals] = useState<DeveloperProposal[]>([]);
  const [olympus, setOlympus] = useState<OlympusSnap | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const [props, report] = await Promise.all([fetchDeveloperProposals(), fetchDeveloperReport()]);
    setProposals((props ?? []).filter((p) => p.status === "proposed"));
    if (report) setNote(report.spoken);
    const token = await getAccessToken();
    if (!token) {
      setOlympus(null);
      return;
    }
    try {
      const response = await fetch("/api/owner/olympus", {
        headers: { Authorization: `Bearer ${token}` },
        cache: "no-store",
      });
      if (response.ok) setOlympus((await response.json()) as OlympusSnap);
      else setOlympus(null);
    } catch {
      setOlympus(null);
    }
  }, []);

  useEffect(() => {
    if (open) void refresh();
  }, [open, refresh]);

  const runBrief = async () => {
    setBusy("brief");
    setNote(null);
    onCloseDesk();
    try {
      const brief = await fetchOwnerBrief();
      if (!brief) {
        const msg = "Owner briefing unavailable. Sign in as the owner account and try again.";
        setNote(msg);
        onMessage?.(msg);
        onSpeak?.(msg);
        return;
      }
      onMessage?.(brief.detail);
      onSpeak?.(brief.spoken);
    } finally {
      setBusy(null);
    }
  };

  const runUpdates = async () => {
    setBusy("updates");
    setNote(null);
    try {
      const report = await fetchDeveloperReport();
      const props = await fetchDeveloperProposals();
      const pending = (props ?? []).filter((p) => p.status === "proposed");
      setProposals(pending);
      if (!report && !pending.length) {
        const msg =
          "No developer report yet. Sign in as owner, or there are no pending proposals. Nothing was deployed.";
        setNote(msg);
        onMessage?.(msg);
        onSpeak?.(msg);
        return;
      }
      const detail = report?.detail ?? `Pending proposals: ${pending.length}. Nothing was deployed.`;
      const spoken = report?.spoken ?? `${pending.length} proposed update${pending.length === 1 ? "" : "s"} waiting.`;
      setNote(spoken);
      onMessage?.(detail);
      onSpeak?.(spoken);
    } finally {
      setBusy(null);
    }
  };

  const decide = async (proposal: DeveloperProposal, action: "approve" | "reject" | "request_changes") => {
    setBusy(proposal.id);
    const result = await decideDeveloperProposal(
      proposal,
      action,
      action === "approve" ? "Approved from Hera command desk. Do not deploy automatically." : "Reviewed from Hera desk.",
    );
    setNote(result.message);
    onMessage?.(result.message);
    onSpeak?.(result.message);
    await refresh();
    setBusy(null);
  };

  const olympusPost = async (body: Record<string, unknown>, label: string) => {
    setBusy(label);
    const token = await getAccessToken();
    if (!token) {
      setNote("Sign in as the owner account for Olympus.");
      setBusy(null);
      return;
    }
    try {
      const response = await fetch("/api/owner/olympus", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const payload = (await response.json().catch(() => null)) as { reason?: string; error?: string } | null;
      const msg = payload?.reason || payload?.error || (response.ok ? "Olympus updated." : "Olympus request failed.");
      setNote(msg);
      onMessage?.(msg);
      onSpeak?.(msg);
      await refresh();
    } finally {
      setBusy(null);
    }
  };

  const actions: { label: string; run: () => void }[] = [
    {
      label: "Daily briefing",
      run: () => void runBrief(),
    },
    {
      label: "Business analytics",
      run: () => void runBrief(),
    },
    {
      label: "Approve updates",
      run: () => void runUpdates(),
    },
    {
      label: "System health",
      run: () => {
        onCloseDesk();
        onAsk("What problems need fixing in SyNexus right now? Use live owner context only. Do not invent outages.");
      },
    },
    {
      label: "Development",
      run: () => {
        onCloseDesk();
        void runUpdates();
      },
    },
    {
      label: "Security center",
      run: () => {
        onCloseDesk();
        onAsk(
          "What security status can you verify right now for SyNexus? Use only verified owner and Shield data. Do not invent threats.",
        );
      },
    },
  ];

  return (
    <div className="titan-desk">
      <div className={`titan-desk__grid${open ? "" : " titan-desk__grid--away"}`}>
        {actions.map((action) => (
          <button key={action.label} type="button" disabled={busy != null} onClick={action.run}>
            {action.label}
          </button>
        ))}
      </div>

      {open ? (
        <div className="titan-desk__controls">
          <div className="titan-desk__links">
            <Link to="/hera-developer">Developer</Link>
            <Link to="/owner/olympus">Olympus</Link>
            <Link to="/owner/integrations">Integrations</Link>
          </div>
          {olympus ? (
            <p className="titan-desk__status">
              Olympus: {olympus.halted ? "HALTED" : "running"}
              {typeof olympus.seats === "number" ? ` · ${olympus.seats} seats` : ""}
              {olympus.tasks?.filter((t) => t.requiresApproval && t.status === "pending").length
                ? ` · ${olympus.tasks.filter((t) => t.requiresApproval && t.status === "pending").length} approval(s)`
                : ""}
            </p>
          ) : null}
          <div className="titan-desk__olympus">
            <button type="button" disabled={busy != null} onClick={() => void olympusPost({ action: "resume" }, "resume")}>
              Resume Olympus
            </button>
            <button type="button" disabled={busy != null} onClick={() => void olympusPost({ action: "halt" }, "halt")}>
              Emergency halt
            </button>
          </div>
          {proposals.length ? (
            <ul className="titan-desk__proposals">
              {proposals.map((p) => (
                <li key={p.id}>
                  <strong>{p.title}</strong>
                  <p>{p.changeSummary}</p>
                  <div className="titan-desk__proposal-actions">
                    <button type="button" disabled={busy != null} onClick={() => void decide(p, "approve")}>
                      {busy === p.id ? "…" : "Approve"}
                    </button>
                    <button type="button" disabled={busy != null} onClick={() => void decide(p, "reject")}>
                      Reject
                    </button>
                    <button type="button" disabled={busy != null} onClick={() => void decide(p, "request_changes")}>
                      Request changes
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="titan-desk__status">No pending developer proposals.</p>
          )}
          {note ? <p className="titan-desk__note">{note}</p> : null}
        </div>
      ) : null}

      <button type="button" className="titan-desk__mic" aria-label="Talk to Hera" onClick={onMic} />
    </div>
  );
}
