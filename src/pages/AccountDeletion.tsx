import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { LEGAL_EFFECTIVE_DATE, OPERATOR_LABEL, SUPPORT_EMAIL } from "../config/site";
import { authHeaders } from "../lib/authSession";
import { getCurrentUser, signOut } from "../lib/supabaseData";
import { hasSupabaseEnv } from "../lib/supabaseClient";

const EFFECTIVE_LABEL = `Effective date: ${LEGAL_EFFECTIVE_DATE}`;
const DELETION_WINDOW = "30 days";

function clearLocalSyNexusData() {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && /^synexus_/i.test(key)) keys.push(key);
    }
    for (const key of keys) localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  try {
    sessionStorage.clear();
  } catch {
    /* ignore */
  }
}

export function AccountDeletion() {
  const { t } = useTranslation();
  const [accountEmail, setAccountEmail] = useState("");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "success" | "error" | "info"; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!hasSupabaseEnv) return;
    void getCurrentUser().then((user) => {
      const email = user?.email?.trim() || null;
      setSignedInEmail(email);
      if (email) setAccountEmail(email);
    });
  }, []);

  async function deleteInApp(): Promise<{ ok: boolean; message: string }> {
    const response = await fetch("/api/account/delete", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(await authHeaders()),
      },
      body: JSON.stringify({ confirmPhrase: "DELETE" }),
      cache: "no-store",
    });
    const body = (await response.json().catch(() => ({}))) as { error?: string; note?: string };
    if (!response.ok) {
      return { ok: false, message: body.error || "In-app account deletion failed." };
    }
    return {
      ok: true,
      message: body.note || "Your SyNexus account was deleted. Local data on this device was cleared.",
    };
  }

  function openMailtoFallback(email: string) {
    const subject = "SyNexus account deletion request";
    const body = [
      "Please delete my SyNexus Operator account and associated personal data.",
      "",
      `Account email: ${email}`,
      `Requested at: ${new Date().toISOString()}`,
      `Page: ${typeof window !== "undefined" ? window.location.href : "/account-deletion"}`,
      "",
      "I understand deletion is permanent and may take up to 30 days.",
    ].join("\n");
    window.location.href = `mailto:${encodeURIComponent(SUPPORT_EMAIL)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    const email = accountEmail.trim();
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setNote({ tone: "error", text: "Enter the email address for the SyNexus account to delete." });
      return;
    }
    if (!confirm) {
      setNote({ tone: "error", text: "Confirm that you want this account deleted." });
      return;
    }
    if (confirmPhrase.trim().toUpperCase() !== "DELETE") {
      setNote({ tone: "error", text: "Type DELETE to confirm permanent account deletion." });
      return;
    }

    setBusy(true);
    setNote(null);

    try {
      if (signedInEmail) {
        const result = await deleteInApp();
        if (result.ok) {
          clearLocalSyNexusData();
          try {
            await signOut();
          } catch {
            /* session may already be cleared */
          }
          setSignedInEmail(null);
          setNote({ tone: "success", text: result.message });
          return;
        }
        setNote({
          tone: "info",
          text: `${result.message} Opening email fallback to ${SUPPORT_EMAIL}.`,
        });
        openMailtoFallback(email);
        clearLocalSyNexusData();
        return;
      }

      openMailtoFallback(email);
      clearLocalSyNexusData();
      setNote({
        tone: "success",
        text: `Signed-out deletion uses email verification. Send the draft to ${SUPPORT_EMAIL}. Local SyNexus data on this device was cleared.`,
      });
    } catch {
      setNote({
        tone: "error",
        text: `Could not complete deletion. Email ${SUPPORT_EMAIL} with subject “Account deletion” and your account email.`,
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page legal-page">
      <p className="legal-page__eyebrow">{EFFECTIVE_LABEL}</p>
      <h1 className="legal-page__title">{t("accountDeletion.title")}</h1>
      <p className="legal-page__summary">
        Use this page to delete your SyNexus Operator account and related personal data held by{" "}
        {OPERATOR_LABEL}. Signed-in users can delete in-app immediately. Signed-out users verify by email.
        To delete some data <strong>without</strong> closing your account, use{" "}
        <Link to="/data-deletion">data deletion</Link> instead.
      </p>

      <section className="legal-section marketing-panel">
        <h2>How to delete your account</h2>
        <ol>
          <li>Enter the email used for your SyNexus Operator Link account.</li>
          <li>Confirm you want the account deleted.</li>
          <li>Type <strong>DELETE</strong> to confirm.</li>
          <li>
            If you are signed in, SyNexus deletes the account through the secure in-app API. If you are signed
            out, or the API is unavailable, email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> completes verification.
          </li>
        </ol>
        {signedInEmail ? (
          <p>
            You are signed in as <strong>{signedInEmail}</strong>. Submitting runs secure in-app deletion, signs
            you out, and clears local SyNexus data on this device.
          </p>
        ) : (
          <p>
            You are not signed in. Submit to open a verification email from the address on the account, or sign
            in first for immediate in-app deletion.
          </p>
        )}

        <form className="contact-page__form" onSubmit={onSubmit} style={{ marginTop: "1.25rem" }}>
          <label className="contact-page__label" htmlFor="delete-account-email">
            Account email
          </label>
          <input
            id="delete-account-email"
            className="contact-page__input"
            type="email"
            autoComplete="email"
            required
            value={accountEmail}
            onChange={(e) => setAccountEmail(e.target.value)}
            placeholder="you@example.com"
          />

          <label
            className="contact-page__label"
            htmlFor="delete-account-confirm"
            style={{ display: "flex", gap: "0.5rem", alignItems: "flex-start", marginTop: "1rem" }}
          >
            <input
              id="delete-account-confirm"
              type="checkbox"
              checked={confirm}
              onChange={(e) => setConfirm(e.target.checked)}
              style={{ marginTop: "0.2rem" }}
            />
            <span>
              I want this SyNexus account and associated personal data deleted. I understand this cannot be
              undone once completed.
            </span>
          </label>

          <label className="contact-page__label" htmlFor="delete-account-phrase" style={{ marginTop: "1rem" }}>
            Type DELETE to confirm
          </label>
          <input
            id="delete-account-phrase"
            className="contact-page__input"
            type="text"
            autoComplete="off"
            required
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder="DELETE"
          />

          <button className="contact-page__submit" type="submit" disabled={busy} style={{ marginTop: "1rem" }}>
            {busy ? t("accountDeletion.busy") : signedInEmail ? "Delete my account" : t("accountDeletion.submit")}
          </button>
        </form>

        {note ? (
          <p
            className={
              note.tone === "error"
                ? "contact-page__note contact-page__note--error"
                : "contact-page__note contact-page__note--success"
            }
            role="status"
            style={{ marginTop: "1rem" }}
          >
            {note.text}
          </p>
        ) : null}
      </section>

      <section className="legal-section marketing-panel">
        <h2>What is deleted</h2>
        <p>After verification (or immediate in-app deletion while signed in), we delete or irreversibly de-identify:</p>
        <ul>
          <li>Auth account (email / login identifiers)</li>
          <li>Profile fields (username, display name, bio, plan flags on our systems)</li>
          <li>Watchlists, tracked tokens, membership ledger rows, and preference data tied to your user id</li>
          <li>Support tickets and bug reports we can reasonably link to your account email</li>
        </ul>
      </section>

      <section className="legal-section marketing-panel">
        <h2>What may be retained</h2>
        <ul>
          <li>Billing / tax records held by Apple or payment processors for legal retention</li>
          <li>Aggregated analytics that cannot reasonably identify you</li>
          <li>Records we must keep for fraud prevention, security, or legal compliance</li>
          <li>
            On-chain activity is public and not controlled by SyNexus — we never hold your wallet keys or
            custody funds
          </li>
        </ul>
      </section>

      <section className="legal-section marketing-panel">
        <h2>Timeline</h2>
        <p>
          Signed-in in-app deletion completes immediately when the API is healthy. Email-verified requests aim
          for completion within <strong>{DELETION_WINDOW}</strong>.
        </p>
        <p>
          Canceling a paid plan stops future charges per our{" "}
          <Link to="/refund-policy">Refund Policy</Link>; cancellation alone does not delete your account —
          use this page for deletion.
        </p>
      </section>

      <p className="legal-page__back">
        <Link to="/data-deletion">Delete data, keep account</Link>
        {" · "}
        <Link to="/privacy">Privacy Policy</Link>
        {" · "}
        <Link to="/contact">Contact</Link>
        {" · "}
        <Link to="/terms">Terms</Link>
        {" · "}
        <Link to="/">← Back to feed</Link>
      </p>
    </div>
  );
}
