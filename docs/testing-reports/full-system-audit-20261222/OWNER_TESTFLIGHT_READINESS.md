# SyNexus · Hera · Alexis — Full System Audit & TestFlight Readiness

**Date:** 2026-12-22  
**Branch:** `feat/titan-master-execution` @ `5d34d03` (+ local Stripe/canon edits)  
**Baseline:** `SYNEXUS-LOCKED-BASELINE-V1` (untouched)  
**Live trading:** `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` (must stay)

---

## Executive verdict

| Gate | Status |
| --- | --- |
| Product engineering (web, SynScan, wallets, auth, Hera exam history) | **Strong / largely ready** |
| Stripe live billing + webhooks + membership | **PASS** (verified today) |
| Hera intelligence / voice (automated) | **PASS** (prior certs; canon Stripe fix applied today) |
| Alexis army / safety wiring | **PASS** (100 drills; paper-only) |
| Alexis measured trading edge (72% WR / 25% day) | **NOT MET** — keep paper-only; not a TestFlight ship blocker if marketed honestly |
| Apple signed archive / TestFlight upload | **BLOCKED** — owner Apple portal work |
| Release sync (merge → main → prod shell for Capacitor) | **OPEN** — owner approve merge/deploy |
| Physical iPhone E2E | **UNTESTED** |

**TestFlight readiness:** software is close; **Apple signing + release sync + physical device checks** are the remaining hard gates. Do **not** promise Alexis live profits in TestFlight.

---

## What is wired and healthy

### SyNexus (product)
- Capacitor iOS shell `ios/App` → `com.synexus.app` v**1.5** build **3**, loads `https://www.synexus.pro`
- SynScan, markets pulse, Wire RSS (`/api/wire/news` live, 40 items fresh today)
- Auth + Turnstile fail-closed; membership tiers Next Level $10 / Pantheon $20
- Stripe live: prices, 9 webhook events, signing secret accepted, Supabase activate/upgrade/downgrade/cancel verified
- Brand / SynScan / bottom-nav / logo locks respected

### Hera
- Sole member-facing intelligence; Marin realtime; companion Android `com.titanai.hera` v1.20 (`versionCode` 22)
- Prior accuracy: **99.90%** / 1,000-Q + **100%** unseen 200-Q (Dec 17–18 remediation)
- **Fixed today:** platform canon no longer claims “does NOT use Stripe” — web Stripe + iOS Apple IAP stated honestly (`PLATFORM_CANON_VERSION = 2026-12-22.1`)
- **Hash locks refreshed (owner-approved 2026-12-22):** `HeraRealtimeController.ts` + `OracleSupremeChat.tsx` → `verify-hera-companion-protected.mjs` **PASS (18/18)**; hera-voice **69/69**. Bundled companion `www` still dated **2026-12-19**; companion release build still uses **debug signing**.

### Alexis
- Five-agent paper pipeline + Myrmidon 100 roles drilled (**100/0/0**)
- Aegis 50% cap, Challenger veto, live hard-off enforced
- Local learning worker **alive**; legion analysts on probation (insufficient closed evidence)
- Shadow policies still net-negative after fees → stand-aside / paper only
- Pantheon-gated in API (`membership.tier === pantheon || owner`)

---

## Left to do (ordered for TestFlight)

### P0 — Owner must do (blocks upload)

1. ~~**Hera certified voice lock**~~ **DONE** (owner-approved lock refresh; verify 18/18 + hera-voice 69/69)

2. **Apple Developer / App Store Connect**
   - Register explicit App ID `com.synexus.app` (not only wildcard)
   - Register at least one iPhone UDID **or** use App Store distribution profile path
   - Confirm App Store Connect app record + Agreements/Tax/Banking
   - Archive `ios/App/App.xcodeproj` scheme `App` → TestFlight (owner approval before upload)

3. **Release synchronization**
   - Commit remaining billing/canon diffs
   - Merge/PR `feat/titan-master-execution` → `main` (or deploy approved tip)
   - Ensure Capacitor shell’s production host matches the release you want Testers to see
   - Redeploy Production after merge (owner approve)

4. **Physical iPhone smoke (after signed install)**
   - Mic / Marin barge-in / app-background mic stop
   - Face ID + secure storage
   - Sign-in + Turnstile + Stripe/IAP path (sandbox)
   - Pantheon gate for Alexis + social

### P1 — Should do before or just after TF

5. Clean Vercel Production typos / junk names: `STIPE_PANTHEON_PRICE_ID`, `GPLUS_*`, `VITE_SOLONA_*`, pasted-token-as-name if still present; remove unused `VITE_BIRDEYE_*` / RevenueCat leftovers from local if any  
6. Confirm Production crons with `CRON_SECRET` (secret now present; Wire RSS already live via `/api/wire/news`)  
7. Optional Stripe: enable `invoice.payment_succeeded` (renewals already covered by `invoice.paid`)  
8. Rebundle Hera companion `www` after voice lock refresh; move companion APK off debug signing when keystore ready  
9. Alexis: keep measuring paper closed outcomes only — do not market 72%/25% until measured; surface paper/desk status in Pantheon UI when ready

### P2 — Upgrades / make better (not TF blockers)

9. Pin OpenAI models that exist on the account (`gpt-realtime-2.1` / chat pin) to cut cold-connect fallbacks  
10. Alexis strategy R&D in paper only (cost drag / exit logic) — isolated from release  
11. Moderate npm advisories in `@solana/web3.js` tree — defer breaking major  
12. Hera Android companion forward-only APK path when shipping companion updates  
13. Credential rotation schedule (OpenAI, Turnstile, Supabase service role) per prior rotation doc  

---

## Do not change for TestFlight

- Logo / brand colors / SynScan home wiring / bottom nav  
- Hera face, Marin voice, wake surfaces  
- Live trading hard-off  
- No second chatbot / CrewAI / parallel agent framework  
- No Paddle / Stripe RevenueCat / Square restore  

---

## Suggested “go” checklist (owner)

- [ ] Apple App ID + profile / device ready  
- [ ] Merge + Production deploy approved  
- [ ] `npx cap sync ios` from that Production-aligned build  
- [ ] Archive + TestFlight upload (explicit approval)  
- [ ] Physical device smoke signed off  
- [ ] Marketing copy: Alexis = paper / Pantheon intelligence, not live profit guarantee  
