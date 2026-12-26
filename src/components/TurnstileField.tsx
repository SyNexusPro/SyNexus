import { useEffect, useRef, useState } from "react";
import { mountTurnstile, turnstileEnabled, type TurnstileWidget } from "../security/turnstileClient";

type Props = {
  onToken: (token: string) => void;
  onExpire?: () => void;
  /** Bump to force remount after a failed submit. */
  resetKey?: number;
  disabled?: boolean;
};

type WidgetStatus = "loading" | "ready" | "verified" | "error";

/** Cloudflare Turnstile widget — renders only when VITE_TURNSTILE_SITE_KEY is set. */
export function TurnstileField({ onToken, onExpire, resetKey = 0, disabled = false }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<TurnstileWidget | null>(null);
  const onTokenRef = useRef(onToken);
  const onExpireRef = useRef(onExpire);
  onTokenRef.current = onToken;
  onExpireRef.current = onExpire;

  const [retryNonce, setRetryNonce] = useState(0);
  const [status, setStatus] = useState<WidgetStatus>("loading");
  const [errorText, setErrorText] = useState("");

  useEffect(() => {
    if (!turnstileEnabled()) return;
    const host = hostRef.current;
    if (!host) return;
    // Each mount gets its own node. Cloudflare rejects a second render into a container still in use.
    const el = document.createElement("div");
    host.replaceChildren(el);
    let cancelled = false;
    setStatus("loading");
    setErrorText("");

    const slowTimer = window.setTimeout(() => {
      if (!cancelled) {
        setStatus((prev) => (prev === "loading" ? "error" : prev));
        setErrorText((prev) =>
          prev || "Security check is taking too long to load. Tap Retry below.",
        );
      }
    }, 9000);

    void mountTurnstile(el, {
      onToken: (token) => {
        if (cancelled) return;
        window.clearTimeout(slowTimer);
        setStatus("verified");
        setErrorText("");
        onTokenRef.current(token);
      },
      onError: (code) => {
        if (cancelled) return;
        window.clearTimeout(slowTimer);
        setStatus("error");
        const suffix = code ? ` (${code})` : "";
        setErrorText(`Security check could not verify${suffix}. Tap Retry security check.`);
        onExpireRef.current?.();
      },
      onExpire: () => {
        if (cancelled) return;
        setStatus("ready");
        onExpireRef.current?.();
      },
    })
      .then((widget) => {
        if (cancelled) {
          widget?.destroy();
          return;
        }
        window.clearTimeout(slowTimer);
        widgetRef.current = widget;
        if (widget) {
          setStatus((prev) => (prev === "verified" ? "verified" : "ready"));
        } else {
          setStatus("error");
          setErrorText("Security check widget unavailable. Tap Retry security check.");
        }
      })
      .catch(() => {
        if (cancelled) return;
        window.clearTimeout(slowTimer);
        setStatus("error");
        setErrorText("Security check failed to load (check ad blocker / network).");
      });

    return () => {
      cancelled = true;
      window.clearTimeout(slowTimer);
      widgetRef.current?.destroy();
      widgetRef.current = null;
    };
  }, [resetKey, retryNonce]);

  if (!turnstileEnabled()) return null;

  return (
    <div className="turnstile-field" aria-label="Security check">
      <div
        ref={hostRef}
        className="turnstile-field__widget"
        style={disabled ? { opacity: 0.6, pointerEvents: "none" } : undefined}
      />
      {status === "loading" ? (
        <p style={{ margin: "6px 0 0", fontSize: "0.78rem", color: "#C0C0C0", textAlign: "center" }}>
          Loading security check…
        </p>
      ) : null}
      {status === "error" ? (
        <div style={{ marginTop: "8px", textAlign: "center" }}>
          <p style={{ margin: "0 0 6px", fontSize: "0.78rem", color: "#ff405c" }}>{errorText}</p>
          <button
            type="button"
            disabled={disabled}
            onClick={() => {
              onExpireRef.current?.();
              setRetryNonce((n) => n + 1);
            }}
            style={{
              background: "#000000",
              color: "#FFFFFF",
              border: "1px solid #8B00FF",
              borderRadius: "8px",
              padding: "8px 14px",
              fontSize: "0.8rem",
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            Retry security check
          </button>
        </div>
      ) : null}
    </div>
  );
}
