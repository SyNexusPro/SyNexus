import { useState } from "react";
import { submitAppeal } from "../services/communityModeration";

export function AppealForm({ onDone }: { onDone?: () => void }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setStatus(null);
    try {
      await submitAppeal(message);
      setMessage("");
      setStatus("Appeal submitted. Staff / owner will review.");
      onDone?.();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not submit appeal.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cx-appeal">
      <p className="cx-muted">Explain why your Wire access should be restored. Keep it factual.</p>
      <textarea
        value={message}
        onChange={(e) => setMessage(e.target.value)}
        maxLength={2000}
        rows={4}
        placeholder="Appeal message…"
        aria-label="Moderation appeal"
      />
      <button type="button" className="cx-btn" disabled={busy || !message.trim()} onClick={() => void submit()}>
        {busy ? "Sending…" : "Submit appeal"}
      </button>
      {status ? <p className="cx-muted" role="status">{status}</p> : null}
    </div>
  );
}
