import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { hasStoredOwnerGrant, unlockOwnerAccess } from "../lib/ownerAccess";
import { PasswordRevealToggle } from "./PasswordRevealToggle";

type Props = {
  /** After unlock, navigate here (default /pulse). */
  redirectTo?: string;
  compact?: boolean;
};

export function GodModeLogin({ redirectTo = "/pulse", compact = false }: Props) {
  const navigate = useNavigate();
  const [commandId, setCommandId] = useState("");
  const [commandKey, setCommandKey] = useState("");
  const [showKey, setShowKey] = useState(false);
  const [busy, setBusy] = useState(false);
  const [active, setActive] = useState(() => hasStoredOwnerGrant());
  const [message, setMessage] = useState<{ tone: "info" | "success" | "error"; text: string } | null>(
    null,
  );

  useEffect(() => {
    setActive(hasStoredOwnerGrant());
  }, []);

  async function handleSubmit() {
    if (busy) return;
    if (!commandId.trim() || !commandKey) {
      setMessage({ tone: "error", text: "Enter your god mode ID and key." });
      return;
    }

    setBusy(true);
    setMessage({ tone: "info", text: "Verifying god mode credentials…" });

    const result = await unlockOwnerAccess(commandId, commandKey);
    if (!result.ok) {
      setMessage({ tone: "error", text: result.message });
      setBusy(false);
      return;
    }

    setActive(true);
    setCommandKey("");
    setMessage({ tone: "success", text: result.message });
    setBusy(false);
    // Hard navigation so Owner Hera remounts and re-verifies the Supabase session.
    window.setTimeout(() => {
      if (redirectTo.startsWith("/owner/hera") || redirectTo.startsWith("/god")) {
        window.location.assign(redirectTo);
        return;
      }
      navigate(redirectTo);
    }, 400);
  }

  if (active) {
    return (
      <section className={`god-mode-login${compact ? " god-mode-login--compact" : ""}`} aria-label="God mode">
        <p className="god-mode-login__badge">God mode active</p>
        <p className="god-mode-login__lede">
          Full SyNexusPro access is unlocked on this device — analytics, Sentinels, and Titan without billing.
        </p>
        <div className="god-mode-login__actions">
          <Link to="/owner/hera" className="god-mode-login__cta">
            Open Hera
          </Link>
          <Link to="/hera-developer" className="god-mode-login__cta god-mode-login__cta--secondary">
            Hera Developer
          </Link>
          <Link to="/owner/olympus" className="god-mode-login__cta god-mode-login__cta--secondary">
            Olympus
          </Link>
          <Link to="/owner/integrations" className="god-mode-login__cta god-mode-login__cta--secondary">
            Integrations
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className={`god-mode-login${compact ? " god-mode-login--compact" : ""}`} aria-label="God mode sign-in">
      <p className="god-mode-login__eyebrow">SyNexus · operator override</p>
      <h1 className="god-mode-login__title">God mode</h1>
      <p className="god-mode-login__lede">
        Server-verified owner login. Unlocks full Pro, analytics, and command center access without a subscription.
      </p>

      {message ? (
        <p className={`god-mode-login__message god-mode-login__message--${message.tone}`} role="status">
          {message.text}
        </p>
      ) : null}

      <form
        className="god-mode-login__fields"
        onSubmit={(event) => {
          event.preventDefault();
          void handleSubmit();
        }}
      >
        <label className="god-mode-login__field">
          <span>God mode ID</span>
          <input
            type="text"
            autoComplete="username"
            value={commandId}
            disabled={busy}
            placeholder="Owner email"
            onChange={(event) => setCommandId(event.target.value)}
          />
        </label>
        <label className="god-mode-login__field">
          <span>God mode key</span>
          <div className="password-reveal">
            <input
              type={showKey ? "text" : "password"}
              autoComplete="current-password"
              value={commandKey}
              disabled={busy}
              placeholder="••••••••••••••••"
              onChange={(event) => setCommandKey(event.target.value)}
            />
            <PasswordRevealToggle
              revealed={showKey}
              disabled={busy}
              noun="key"
              onToggle={() => setShowKey((v) => !v)}
            />
          </div>
        </label>

        <button type="submit" className="god-mode-login__submit" disabled={busy}>
          {busy ? "Verifying…" : "Enter god mode"}
        </button>
      </form>

      <p className="god-mode-login__footnote">
        Use your server-configured god mode ID and key — not your regular SyNexus sign-in email unless
        you set <code className="god-mode-login__code">SYNEXUS_OWNER_EMAIL</code> to match. Restart{" "}
        <code className="god-mode-login__code">npm run dev</code> after changing <code className="god-mode-login__code">.env</code>.
      </p>
    </section>
  );
}
