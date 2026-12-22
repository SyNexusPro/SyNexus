# SyNexus Stripe E2E Payment Audit (TEST ONLY)

- Generated: 2026-12-22T16:33:33.160Z
- Environment: isolated claimable sandbox `acct_1UpUMAA9fm4a2Tqb` (no real cards / no live charges)
- Production status preserved: mode=`live` configured=`true`
- Alexis live hard-off: `true`
- Overall: **PASS** (17/17 passed)

| Result | Check | Evidence |
| --- | --- | --- |
| PASS | Isolated Stripe test environment active (test keys + prices + webhook) | mode=test configured=true pub=test wh=true nl=price_1UpVxQA9… pan=price_1UpVxRA9… |
| PASS | Production Stripe remains live/configured (not overwritten by test) | prod mode=live configured=true pub=live |
| PASS | Alexis live trading remains hard-off | ALEXIS_LIVE_EXECUTION_HARD_OFF=true mayExecuteRealFills=false |
| PASS | Next Level $10 checkout + 30-day trial | session=cs_test_a0HojZu0BvIRjJBQ7YOM60MRDFPO68HNYj7MoSpA8Nl8HaGiKzN5DuYWBi livemode=false amount_total=0 unit=1000 interval=month trialApplied=true priceMatch=true |
| PASS | Pantheon $20 checkout + 30-day trial | session=cs_test_a0VT1hZe1yh0ZRj3lxytxAoOZdQRBVqXcbNDKi4O6enKrgvD1uF47UorPU livemode=false amount_total=0 unit=2000 interval=month trialApplied=true priceMatch=true |
| PASS | Successful payment method (tok_visa / 4242) starts subscription | pm=pm_1UpW07A9fm4a2TqbFs7fQy9r last4=4242 sub=sub_1UpW08A9fm4a2TqbwR0Lj6s3 status=trialing trialDays≈30 livemode=false |
| PASS | Declined payment (tok_chargeDeclined) rejected by Stripe | status=402 message=Your card was declined. (This is an unclaimed Stripe sandbox. Dashboard links in this error message will not work until the sandbox is claimed.) |
| PASS | Webhook delivery signature validation (HMAC + fail-closed) | validSig=true badSig=false tampered=false secretKind=whsec_ |
| PASS | Next Level membership activates on trial webhook (permissions) | action=applied status=trialing product=next_level_monthly social=false plan=BASIC |
| PASS | Pantheon membership activates on trial webhook (Alexis + social) | action=applied status=trialing product=the_pantheon_monthly social=true plan=PRO alexisGate=pantheon developer=false |
| PASS | Duplicate webhooks cannot create duplicate memberships | first=applied second=duplicate eventId=evt_audit_nl_dup_1797957206827 |
| PASS | Renewal (invoice.paid) keeps membership active | action=applied status=active grants=true |
| PASS | Cancellation and membership expiration revoke access | cancel_action=applied status=canceled grants_after_cancel=false expired_timestamp_grants=false |
| PASS | No unauthorized membership upgrades via duplicate checkout | ok=false code=subscription_already_active status=409 usePortal=true |
| PASS | Supabase membership activation + duplicate event idempotency | apply=applied status=trialing product=the_pantheon_monthly dup=duplicate cleanup_status=canceled user=1a70a497-fac5-4af9-9c7e-ce6d6adc9f7e |
| PASS | Pantheon grants social network; Next Level does not; owner-only developer | pantheon_social=true next_level_social=false developer_non_owner=false pantheon_plan=PRO (api/_routes/alexis gates pantheon\|\|owner) |
| PASS | Webhook delivery + signature validation (sandbox whsec) | header=t=1797957213,v1=b7a26c65… valid=true |
