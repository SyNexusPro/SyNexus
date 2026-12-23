# Isolated Stripe TEST environment

## Purpose

Run SyNexus subscription audits with Stripe test keys and official test cards/tokens without touching Production live billing.

## What was provisioned (2026-12-22)

| Item | Value (safe to share) |
| --- | --- |
| Sandbox account | `acct_1UpUMAA9fm4a2Tqb` (claimable sandbox, expires ~2026-12-29) |
| Mode | `livemode=false` only |
| Next Level price | `price_1UpVxQA9fm4a2TqbqOjvEn5N` — $10/month |
| Pantheon price | `price_1UpVxRA9fm4a2Tqbg661zDHW` — $20/month |
| Webhook endpoint | `we_1UpVxSA9fm4a2TqbjeCGCxOo` + `whsec_…` (local `.env.stripe-test`) |
| Local secrets file | `.env.stripe-test` (gitignored via `.env*`) |
| Meta (no secrets) | `.alexis-intelligence/stripe-test-sandbox-meta.json` |

Production (`www.synexus.pro`) keeps `sk_live_` / `pk_live_` / live price IDs. Confirmed via `/api/membership/stripe/status` → `mode=live`.

## How to re-run the audit

```bash
# Requires Supabase admin vars from .env.local for the live DB membership check:
eval "$(python3 - <<'PY'
from pathlib import Path
import shlex
want={'SUPABASE_DB_URL','SUPABASE_SERVICE_ROLE_KEY','SUPABASE_SECRET_KEY','VITE_SUPABASE_URL','SUPABASE_URL'}
for line in Path('.env.local').read_text().splitlines():
  if '=' in line and not line.strip().startswith('#'):
    k,v=line.split('=',1)
    if k.strip() in want:
      print(f'export {k.strip()}={shlex.quote(v.strip().strip(chr(34)).strip(chr(39)))}')
PY
)"

node --env-file=.env.stripe-test --import tsx scripts/qa/stripe-e2e-audit.mts
```

## Official Stripe test tokens used

- Success: `tok_visa` → card last4 `4242`
- Decline: `tok_chargeDeclined` → HTTP 402 “Your card was declined”

## Claim the sandbox (optional)

If you want a durable Dashboard sandbox under SyNexus LLC, run `stripe sandboxes claim` or open the claim URL printed when the sandbox was created. Until claimed, the key is `rkcs_test_…` (supported by `stripeKeyMode`).

## Do not

- Put test keys into Vercel **Production**
- Overwrite Production price IDs
- Process real card payments for this audit
- Enable Alexis live trading
