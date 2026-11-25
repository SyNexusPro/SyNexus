import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabaseClient";
import { timeAgo } from "../services/communityFeed";

type ReportRow = {
  id: string;
  reason: string;
  detail: string | null;
  status: string;
  created_at: string;
  reporter_id: string;
  target_user_id: string | null;
  post_id: string | null;
};

export function StaffModPanel() {
  const [rows, setRows] = useState<ReportRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = async () => {
    if (!supabase) return;
    const { data, error: err } = await supabase
      .from("community_reports")
      .select("id, reason, detail, status, created_at, reporter_id, target_user_id, post_id")
      .eq("status", "open")
      .order("created_at", { ascending: false })
      .limit(40);
    if (err) {
      setError(err.message);
      setRows([]);
      return;
    }
    setError(null);
    setRows((data ?? []) as ReportRow[]);
  };

  useEffect(() => {
    void load();
  }, []);

  const setStatus = async (id: string, status: "resolved" | "dismissed" | "reviewing") => {
    if (!supabase) return;
    setBusyId(id);
    try {
      const { error: err } = await supabase.from("community_reports").update({ status }).eq("id", id);
      if (err) throw err;
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not update report.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="cx-staff">
      <h3 className="cx-panel__title">Owner / staff queue</h3>
      <p className="cx-muted">Open Hera Shield reports. Owner administrative controls only.</p>
      {error ? <p className="cx-error">{error}</p> : null}
      {!rows.length && !error ? <p className="cx-muted">No open reports.</p> : null}
      <ul className="cx-staff__list">
        {rows.map((r) => (
          <li key={r.id}>
            <strong>{r.reason}</strong>
            <span className="cx-muted"> · {timeAgo(r.created_at)}</span>
            {r.detail ? <p>{r.detail}</p> : null}
            <div className="cx-forge__actions">
              <button type="button" className="cx-btn cx-btn--ghost" disabled={busyId === r.id} onClick={() => void setStatus(r.id, "reviewing")}>
                Reviewing
              </button>
              <button type="button" className="cx-btn" disabled={busyId === r.id} onClick={() => void setStatus(r.id, "resolved")}>
                Resolve
              </button>
              <button type="button" className="cx-btn cx-btn--ghost" disabled={busyId === r.id} onClick={() => void setStatus(r.id, "dismissed")}>
                Dismiss
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
