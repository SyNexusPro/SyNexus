import { useCallback, useEffect, useState } from "react";
import { authHeaders } from "../../lib/authSession";

type Job = {
  id: string;
  command: string;
  kind: string;
  status: string;
  progress: string;
  result: string;
  requiresApproval: boolean;
};

type Snapshot = {
  halted: boolean;
  jobs: Job[];
};

async function loadJobs(): Promise<Snapshot | null> {
  const response = await fetch("/api/owner/hera/jobs", { headers: await authHeaders(), cache: "no-store" });
  if (!response.ok) return null;
  return (await response.json()) as Snapshot;
}

export function HeraOwnerCommandCenter() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [command, setCommand] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const refresh = useCallback(async () => {
    const next = await loadJobs();
    if (next) setSnapshot(next);
  }, []);

  const submit = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const response = await fetch("/api/owner/hera/jobs", {
      method: "POST",
      headers: await authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ command: trimmed }),
    });
    const body = (await response.json().catch(() => null)) as { error?: string; job?: Job } | null;
    setMessage(response.ok ? `Assignment ${body?.job?.status ?? "queued"}.` : body?.error || "The command could not start.");
    setCommand("");
    await refresh();
  }, [refresh]);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => void refresh(), 4000);
    const onCommand = (event: Event) => {
      const text = (event as CustomEvent<{ text?: string }>).detail?.text?.trim() ?? "";
      if (!text) return;
      if (!/\b(diagnos|diagnostic|health|test|repair|fix|upgrade|develop|deploy|build|monitor|security|performance|progress|stop|agent|investigate|inspect)\b/i.test(text)) {
        return;
      }
      void submit(text);
      setOpen(true);
    };
    window.addEventListener("hera-owner-command", onCommand);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("hera-owner-command", onCommand);
    };
  }, [refresh, submit]);

  async function decide(jobId: string, action: "approve" | "reject" | "pause" | "cancel") {
    await fetch("/api/owner/hera/jobs/decide", {
      method: "POST",
      headers: await authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ jobId, action }),
    });
    await refresh();
  }

  async function stop() {
    await fetch("/api/owner/hera/jobs/stop", {
      method: "POST",
      headers: await authHeaders({ "Content-Type": "application/json" }),
      body: "{}",
    });
    setMessage("Emergency stop is active.");
    await refresh();
  }

  const jobs = snapshot?.jobs ?? [];
  const approvals = jobs.filter((job) => job.status === "awaiting_approval");

  return (
    <aside className={`hera-command${open ? " hera-command--open" : ""}`} aria-label="Hera development command center">
      <button type="button" className="hera-command__toggle" onClick={() => setOpen((value) => !value)}>
        {open ? "Hide command center" : "Command center"}
      </button>
      {open ? (
        <div className="hera-command__panel">
          <p className="hera-command__eyebrow">Owner command</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void submit(command);
            }}
          >
            <label className="hera-command__label">
              Text command
              <input
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                maxLength={500}
                placeholder="Run system diagnostics"
              />
            </label>
            <button type="submit">Start assignment</button>
          </form>
          {message ? <p role="status">{message}</p> : null}
          <p>{snapshot?.halted ? "Emergency stop is active." : "Development jobs continue on the server."}</p>
          <h2>System health</h2>
          <p>
            {jobs.find((job) => (job.kind === "diagnostics" || job.kind === "health" || job.kind === "integrations") && job.result)?.result
              || "Ask Hera for system health or diagnostics to refresh this report."}
          </p>
          <h2>Progress reports</h2>
          <p>
            {jobs.find((job) => job.kind === "progress" && job.result)?.result
              || (jobs[0] ? `${jobs[0].status}: ${jobs[0].progress}` : "No progress report has been recorded yet.")}
          </p>
          <h2>Active tasks</h2>
          {jobs.length === 0 ? <p>No development assignments yet.</p> : null}
          {jobs.slice(0, 8).map((job) => (
            <article key={job.id} className="hera-command__job">
              <strong>{job.status}</strong>
              <p>{job.command}</p>
              <p>{job.progress}</p>
              {job.result ? <p>{job.result}</p> : null}
              <div className="hera-command__actions">
                <button type="button" onClick={() => void decide(job.id, "pause")}>Pause</button>
                <button type="button" onClick={() => void decide(job.id, "cancel")}>Cancel</button>
              </div>
            </article>
          ))}
          <h2>Approval requests</h2>
          {approvals.length === 0 ? <p>No approvals waiting.</p> : null}
          {approvals.map((job) => (
            <article key={job.id} className="hera-command__job">
              <p>{job.command}</p>
              <div className="hera-command__actions">
                <button type="button" onClick={() => void decide(job.id, "approve")}>Approve</button>
                <button type="button" onClick={() => void decide(job.id, "reject")}>Reject</button>
              </div>
            </article>
          ))}
          <button type="button" className="hera-command__stop" onClick={() => void stop()}>
            Emergency stop
          </button>
        </div>
      ) : null}
    </aside>
  );
}
