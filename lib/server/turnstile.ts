/**
 * Cloudflare Turnstile server-side verification (free tier).
 * When TURNSTILE_SECRET_KEY is unset, verification is skipped so local/dev stays usable;
 * production should set TURNSTILE_SECRET_KEY + VITE_TURNSTILE_SITE_KEY.
 */

export type TurnstileEnv = Record<string, string | undefined>;

export type TurnstileResult = { ok: true; skipped?: boolean } | { ok: false; error: string };

const SITEVERIFY = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

/** Server-only secret. Never read VITE_* — those are bundled into the browser. */
export function turnstileSecretFromEnv(env: TurnstileEnv): string {
  return (env.TURNSTILE_SECRET_KEY || "").trim();
}

export function turnstileConfigured(env: TurnstileEnv): boolean {
  return Boolean(turnstileSecretFromEnv(env));
}

export async function verifyTurnstileToken(
  token: string | null | undefined,
  env: TurnstileEnv,
  remoteip?: string | null,
): Promise<TurnstileResult> {
  if ((env.VITE_TURNSTILE_SECRET_KEY || "").trim()) {
    return { ok: false, error: "Misconfigured bot protection. Remove VITE_TURNSTILE_SECRET_KEY." };
  }

  const secret = turnstileSecretFromEnv(env);
  if (!secret) {
    return { ok: true, skipped: true };
  }

  const responseToken = (token || "").trim();
  if (!responseToken) {
    return { ok: false, error: "Complete the security check and try again." };
  }

  try {
    const body = new URLSearchParams();
    body.set("secret", secret);
    body.set("response", responseToken);
    if (remoteip?.trim()) body.set("remoteip", remoteip.trim());

    const response = await fetch(SITEVERIFY, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      signal: AbortSignal.timeout(8_000),
    });
    const data = (await response.json().catch(() => null)) as {
      success?: boolean;
      "error-codes"?: string[];
    } | null;

    if (!response.ok || !data?.success) {
      return { ok: false, error: "Security check failed. Refresh and try again." };
    }
    return { ok: true };
  } catch {
    return { ok: false, error: "Security check unavailable. Try again shortly." };
  }
}
