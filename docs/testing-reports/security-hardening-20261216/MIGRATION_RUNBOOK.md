# Supabase MFA/RLS migration runbook

## Files

- Apply: `supabase/migrations/20261216_mfa_aal2_rls_hardening.sql`
- Rollback: `supabase/migrations/20261216_mfa_aal2_rls_hardening_rollback.sql`

## Procedure

1. **Backup** — Dashboard PITR snapshot or `pg_dump` of schema `public`.
2. **Staging apply** — SQL editor or `npm run supabase:migrate` against staging project.
3. **Validate**
   - Security Advisor: no critical RLS gaps on `profiles`, `watchlists`, `security_events`.
   - User A session cannot `select` User B watchlists/events.
   - Profile update at AAL1 fails; succeeds after TOTP → AAL2.
4. **Production apply** — same SQL after staging sign-off.
5. **Rollback** — run rollback SQL; if policies break enrollment, restore PITR.

## Notes

- Service role bypasses RLS (server only) — never expose service role to clients.
- Phone MFA remains valid for customers; privileged desks require TOTP AAL2 in app + unlock.

## Applied (2026-12-16)

- Production DB: `20261216_mfa_aal2_rls_hardening.sql` recorded in `synexus_private.schema_migrations`.
- Ensured `public.security_events` base table exists first.
- Dropped legacy OR-permissive `Users * security events` policies; hardened own-row set remains.
- Validated: `jwt_aal()` present; AAL2 write policies on watchlists / watchlist_tokens / profiles updates.
