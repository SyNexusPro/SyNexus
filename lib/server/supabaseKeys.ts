/**
 * Supabase key selection for server-side clients.
 * Accepts legacy JWT keys and the current publishable / secret key formats.
 * Secret keys stay server-side and are never selected for browser clients.
 */

type Env = Record<string, string | undefined>;

function clean(value: string | undefined): string {
  return (value || "").trim().replace(/^["']|["']$/g, "");
}

export function isSupabaseAdminKey(value: string | undefined): boolean {
  const key = clean(value);
  return key.startsWith("sb_secret_") || key.startsWith("eyJ");
}

export function isSupabasePublicKey(value: string | undefined): boolean {
  const key = clean(value);
  return key.startsWith("sb_publishable_") || key.startsWith("eyJ");
}

/** Prefer the current secret key, then a usable legacy service-role JWT. */
export function supabaseAdminKey(env: Env): string {
  const candidates = [env.SUPABASE_SECRET_KEY, env.SUPABASE_SERVICE_ROLE_KEY];
  for (const candidate of candidates) {
    const key = clean(candidate);
    if (isSupabaseAdminKey(key)) return key;
  }
  return "";
}

/** Browser-safe publishable or legacy anon key. Never returns a secret key. */
export function supabasePublicKey(env: Env): string {
  const candidates = [
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
    env.SUPABASE_PUBLISHABLE_KEY,
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    env.VITE_SUPABASE_ANON_KEY,
    env.SUPABASE_ANON_KEY,
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  ];
  for (const candidate of candidates) {
    const key = clean(candidate);
    if (isSupabasePublicKey(key)) return key;
  }
  return "";
}
