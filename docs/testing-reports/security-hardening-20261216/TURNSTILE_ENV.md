# Cloudflare Turnstile — environment variables

## Exact names (required by current code)

| Variable | Where | Public? | Purpose |
| --- | --- | --- | --- |
| `VITE_TURNSTILE_SITE_KEY` | Vercel **Preview + Production** + local `.env.local` | Yes (client) | Widget site key |
| `TURNSTILE_SECRET_KEY` | Vercel **Preview + Production** server env + local `.env.local` | **No** | Server siteverify only |

## Never set

| Bad name | Why |
| --- | --- |
| `VITE_TURNSTILE_SECRET_KEY` | Would ship the secret into JS bundles / APK / GitHub artifacts. API rejects if this is present. |

## Vercel

1. Project → Settings → Environment Variables  
2. Add `VITE_TURNSTILE_SITE_KEY` = Site Key (Production + Preview)  
3. Add `TURNSTILE_SECRET_KEY` = Secret Key (Production + Preview) — **not** prefixed with `VITE_`  
4. Redeploy so the client build picks up the site key  

## Local

In `.env.local` (gitignored):

```bash
VITE_TURNSTILE_SITE_KEY=your_site_key
TURNSTILE_SECRET_KEY=your_secret_key
```

Restart `npm run dev` after changing `VITE_` vars.

## Flows protected

- Registration / login (`QuickOperatorLogin`, Pulse operator link)  
- Password recovery send-code  
- Magic link send  
- Owner unlock (password path)  

Client obtains a widget token → `POST /api/auth/turnstile` verifies with the secret → auth proceeds. Invalid/missing tokens are rejected with 403.
