# Turnstile + MFA/RLS verification — 2026-12-16

## Env (names only — no values logged)

| Location | `VITE_TURNSTILE_SITE_KEY` | `TURNSTILE_SECRET_KEY` | `VITE_TURNSTILE_SECRET_KEY` | Duplicates |
| --- | --- | --- | --- | --- |
| Local `.env.local` | present, non-empty | present, non-empty | absent | none |
| Vercel Production | present (count 1) | present (count 1) | absent | none |

No duplicate variables created during this pass.

## Tests

- `npm run test:security-hardening` — **45/45 pass** (includes empty token reject, VITE_ secret reject, production fail-closed, MFA bypass guards, live hard-off).

## Production probe (`synexus.pro` / deployment URL)

| Attempt | Result |
| --- | --- |
| `POST {}` (empty token) | **403** `Complete the security check…` |
| `POST` fake token | **403** `Security check failed…` |
| `GET` | **405** Method not allowed |

Redeploy: `dpl_6zt68LSH1oBLwfFTGUSPhvMM1zKn` → READY → aliases `synexus.pro`, `www.synexus.pro`.

## Supabase MFA / DB hardening

- Applied `supabase/migrations/20261216_mfa_aal2_rls_hardening.sql` (after ensuring `security_events` base table).
- `public.jwt_aal()` present.
- AAL2 write gates on watchlists / watchlist_tokens / profiles updates.
- Legacy OR-permissive `Users * security events` policies removed; hardened own-row + no client mutate/delete remain.
- Live trading not enabled; Apple submit not performed.
