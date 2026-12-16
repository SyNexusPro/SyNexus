import { useEffect, useRef } from "react";
import { mountTurnstile, turnstileEnabled, type TurnstileWidget } from "../security/turnstileClient";

type Props = {
  onToken: (token: string) => void;
  onExpire?: () => void;
  /** Bump to force remount after a failed submit. */
  resetKey?: number;
  disabled?: boolean;
};

/** Cloudflare Turnstile widget — renders only when VITE_TURNSTILE_SITE_KEY is set. */
export function TurnstileField({ onToken, onExpire, resetKey = 0, disabled = false }: Props) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const widgetRef = useRef<TurnstileWidget | null>(null);
  const onTokenRef = useRef(onToken);
  const onExpireRef = useRef(onExpire);
  onTokenRef.current = onToken;
  onExpireRef.current = onExpire;

  useEffect(() => {
    if (!turnstileEnabled() || disabled) return;
    const el = hostRef.current;
    if (!el) return;
    el.innerHTML = "";
    let cancelled = false;

    void mountTurnstile(el, (token) => {
      if (!cancelled) onTokenRef.current(token);
    }).then((widget) => {
      if (cancelled) {
        widget?.destroy();
        return;
      }
      widgetRef.current = widget;
    });

    return () => {
      cancelled = true;
      widgetRef.current?.destroy();
      widgetRef.current = null;
      onExpireRef.current?.();
    };
  }, [disabled, resetKey]);

  if (!turnstileEnabled()) return null;

  return (
    <div className="turnstile-field" aria-label="Security check">
      <div ref={hostRef} className="turnstile-field__widget" />
    </div>
  );
}
