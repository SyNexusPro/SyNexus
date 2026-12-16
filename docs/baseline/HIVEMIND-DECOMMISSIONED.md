# HiveMind permanent decommissioning

**Status:** Complete — SyNexus is the sole active Vercel application.

## Removed
- Vercel project `hivemind-app` (`prj_2UAMirzAZCt8SFEgN16m2xBsUiyc`)
- Former preview host `hivemind-app-omega.vercel.app`
- Git connection from that project to `SyNexusPro/SyNexus` (disconnected before delete)

## Retained (required by SyNexus)
- GitHub repository `SyNexusPro/SyNexus`
- Vercel project `synexus` and domains `synexus.pro` / `www.synexus.pro`
- Shared Supabase / API credentials on the SyNexus project
- `src/lib/legacyStorageMigrate.ts` — migrates legacy `hivemind_*` browser keys to `synexus_*`
- Preserve-lock test asserting production project name is `synexus`

## Secrets
HiveMind Vercel environment variable exports were written to the dated USB vault under `04-secrets-vault/hivemind-app/` before deletion (file permissions `600`). Values are not committed to Git.

## Cron note
`/api/cron/hera-jobs` schedule changed from `*/10 * * * *` to `40 14 * * *` so Vercel Hobby-plan validation no longer blocks Git deployments. `/api/cron/alexis-paper` stays Hobby-safe at `50 15 * * *` (daily kick); continuous paper desk runs on the owner’s long-lived Node runner, not a sub-daily Vercel cron. Owner may re-enable higher frequency on a Pro plan later without restoring HiveMind.
