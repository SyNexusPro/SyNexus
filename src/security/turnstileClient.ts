/** Client helper for Cloudflare Turnstile (free). No-op when site key is unset. */

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback?: (token: string) => void;
          "error-callback"?: () => void;
          "expired-callback"?: () => void;
          theme?: "dark" | "light" | "auto";
          size?: "normal" | "compact" | "flexible";
        },
      ) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
      getResponse: (widgetId?: string) => string;
    };
  }
}

let scriptPromise: Promise<void> | null = null;

export function turnstileSiteKey(): string {
  return (import.meta.env.VITE_TURNSTILE_SITE_KEY as string | undefined)?.trim() || "";
}

export function turnstileEnabled(): boolean {
  return Boolean(turnstileSiteKey());
}

function loadScript(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.turnstile) return Promise.resolve();
  if (scriptPromise) return scriptPromise;
  scriptPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(`script[src^="${SCRIPT_SRC}"]`);
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Turnstile failed to load.")), {
        once: true,
      });
      if (window.turnstile) resolve();
      return;
    }
    const script = document.createElement("script");
    script.src = SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Turnstile failed to load."));
    document.head.appendChild(script);
  });
  return scriptPromise;
}

export type TurnstileWidget = {
  widgetId: string;
  getToken: () => string;
  reset: () => void;
  destroy: () => void;
};

export async function mountTurnstile(
  el: HTMLElement,
  onToken?: (token: string) => void,
): Promise<TurnstileWidget | null> {
  const sitekey = turnstileSiteKey();
  if (!sitekey) return null;
  await loadScript();
  if (!window.turnstile) return null;
  const widgetId = window.turnstile.render(el, {
    sitekey,
    theme: "dark",
    size: "flexible",
    callback: (token) => onToken?.(token),
  });
  return {
    widgetId,
    getToken: () => window.turnstile?.getResponse(widgetId) || "",
    reset: () => window.turnstile?.reset(widgetId),
    destroy: () => window.turnstile?.remove(widgetId),
  };
}
