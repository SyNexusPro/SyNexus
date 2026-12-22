# Production Stripe webhook verification (2026-12-22)

Read-only / fail-closed probes only. No real payments. No key rotation. No new webhooks. Test-mode credentials preserved.

## Results

| Check | Result | Evidence |
| --- | --- | --- |
| Prod readiness | PASS | `/api/membership/stripe/status` → `mode=live`, `configured=true`, `webhookSecretConfigured=true`, both prices configured |
| Live prices | PASS | Next Level `price_1Uo2u8Fico0MhctlO2VNoXtM` = $10/mo live active; Pantheon `price_1Uo2vgFico0MhctlijoKs2hy` = $20/mo live active |
| Webhook URL | PASS | `we_1UoDAIFico0MhctlsPKslnkb` enabled → `https://www.synexus.pro/api/membership/stripe/webhook` |
| Signature fail-closed | PASS | GET → 405; no `Stripe-Signature` → 401 `signature_header_missing`; bad sig → 401 `signature_mismatch` |
| Local whsec == prod runtime | FAIL | HMAC signed with `.env.local` `STRIPE_WEBHOOK_SECRET` rejected by Production (`signature_mismatch`). Vercel secrets cannot be pulled for direct compare. |
| Stripe Dashboard secret == Vercel | UNVERIFIED | Cannot re-read endpoint signing secret via API after creation. Needs Dashboard “Send test event” → expect HTTP 200. |
| Test env preserved | PASS | `.env.stripe-test` still `rkcs_test_` / `pk_test_`; Preview/Development Stripe test vars left in place |
| Membership activation logic | PASS | `stripeBilling.test.ts` 8/8; webhook apply + duplicate idempotency + Pantheon social/`PRO` gates covered |
| Alexis live hard-off | PASS | `ALEXIS_LIVE_EXECUTION_HARD_OFF=true` (compile-time) |

## Live webhook events (`we_1UoDAI…`)

Enabled today:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.deleted`
- `customer.subscription.pending_update_applied`
- `customer.subscription.paused`
- `customer.subscription.trial_will_end`
- `invoice.paid`
- `invoice.payment_failed`

## Remaining TestFlight blockers

1. **Confirm Vercel Production `STRIPE_WEBHOOK_SECRET` matches Stripe endpoint `we_1UoDAI…`**  
   Local `.env.local` does **not** match the Production runtime secret. In Stripe Dashboard → Developers → Webhooks → that endpoint → **Send test webhook**.  
   - HTTP **200** → Production secret is correct.  
   - HTTP **401** → paste the endpoint’s signing secret into Vercel Production `STRIPE_WEBHOOK_SECRET` again (update in place; do not create a second webhook). Sync `.env.local` to the same value for local parity.

2. **Add `customer.subscription.updated` on the existing live endpoint**  
   Portal upgrade/downgrade path in `processStripeWebhookEvent` depends on this event. It is **not** currently enabled. Edit the existing endpoint’s events only — do not create another webhook.

3. **Optional:** enable `invoice.payment_succeeded` (code accepts it; `invoice.paid` already covers renewals).
