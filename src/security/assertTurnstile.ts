import { turnstileEnabled } from "./turnstileClient";

/**
 * When VITE_TURNSTILE_SITE_KEY is set, require a widget token and verify it
 * through the server (`TURNSTILE_SECRET_KEY` only — never a VITE_ secret).
 */
export async function assertTurnstilePassed(
  token: string | null | undefined,
): Promise<string | undefined> {
  if (!turnstileEnabled()) return undefined;

  const trimmed = (token || "").trim();
  if (!trimmed) {
    throw new Error("Complete the security check and try again.");
  }

  const response = await fetch("/api/auth/turnstile", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ turnstileToken: trimmed }),
    signal: AbortSignal.timeout(10_000),
  });
  const data = (await response.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!response.ok || !data.ok) {
    throw new Error(data.error || "Security check failed. Refresh and try again.");
  }
  return trimmed;
}
