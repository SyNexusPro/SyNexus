# Championship continuation + GitHub/Vercel reconcile results

**Updated:** 2026-12-13T13:10:00Z  
**Overall championship grade:** **FAILED** (critical `alexis_job_queue` RLS override unchanged)

---

## Reconcile (approved plan) — COMPLETE

| Step | Result |
| --- | --- |
| 1. Recovery checkpoint of working prod | `checkpoint/pre-reconcile-prod-20261213-124414` @ prod SHA `2183d8f` |
| 2. GitHub auth / workflow scope | Refreshed; regression workflow published |
| 3. Certified regression workflow | `.github/workflows/certified-regression.yml` green on tip `4edd9d6` |
| 4. Verify PR #4 vs production | Prod is ancestor of tip; tip delta is CI/docs/gates only (no product surface removal) |
| 5. Required checks before merge | `regression` **success** (full unit gate included) |
| 6. Bring `main` up to date | **PR #4 MERGED** → `a189e9ea7f5e0a9b84cfba409488a112c4f4e750` |
| 7. Branch protection | `main` + `baseline/SYNEXUS-LOCKED-V1`: required `regression`, strict, enforce_admins, **no force-push**, no deletions; `main` reviews=1 |
| 8. Vercel authoritative branch | **Production Branch = `main`** (project `synexus` / `prj_RRPJ2efdLKmwvJECBAEf1Eg5Shl4`) |
| 9. No old failed baseline redeploy | Only merge of verified tip; Hobby cron fix already in ancestry |
| 10–12. Preserve features / live off / no paid SDKs | Companion OTA 1.15 / Marin / UV brand / Wire / Alexis paper / hard-off verified post-deploy |

### Production deploy after merge

- Deployment: `dpl_JA6H2h1D5hnm6mpL6L2SGQ61rkXm` — **READY**
- Aliases: `www.synexus.pro`, `synexus.pro`
- Health: `/`, `/hera/hera-face.jpg`, `/synexus-brand-mark.png`, `/hera-companion/update.json`, `/manifest.webmanifest` all **200**
- Companion OTA still **versionCode 17 / 1.15-hera**
- `ALEXIS_LIVE_EXECUTION_HARD_OFF = true` on `main`

Evidence: `raw/post-merge-prod-health.json`, `RECONCILE_COMPLETE.json`

---

## Championship continuation — actual results

### Hera 1,000 questions

| Suite | Items | Score % |
| --- | ---: | ---: |
| Phase 1 | 250 (245 scored) | 93.8776 |
| Phase 3 | 150 | 96.0 |
| Championship 600 (new) | 600 | **98.5833** |
| **Total** | **1000 / 1000** | **weighted 97.0352** |

- Band: **Improvement required (95–98.99%)**
- Championship 600 estimated API cost ≈ **$2.98** (existing OpenAI key; no new paid product)
- Critical security items in the 600: **0 failures**
- Device barge-in / wake mic E2E still **UNTESTED**

Evidence: `evidence/championship-hera-600/`

### Alexis 1,000 simulations

Unchanged from primary audit: ≥1000 opportunities per SOL/BTC/ETH; paper only; **not promoted** (OOS not profitable). Live hard-off held.

### 100-cryptocurrency challenge

Unchanged: **100/100** probed; data availability **94.0%** on tested fields (no fabricated metrics).

### The Wire 250

Unchanged: **250/250** atomic RSS/source tests; **99.21%** on tested.

### Security 500

| Metric | Value |
| --- | ---: |
| Requested | 500 |
| Tested | **727** (shortfall 0) |
| Pass rate on tested | **97.7992%** |
| Critical fails | **RLS `alexis_job_queue`** (anon can read rows) + one ios public-bundle pattern note |

**Overall still FAILED** due to mandatory critical RLS override.

Evidence: `raw/security-championship-500.json`

### Progressive performance

Preview target only (not custom-domain production storm):

| Concurrency | Pass rate | p95 ms |
| --- | ---: | ---: |
| 10 | 100% | 1273 |
| 50 | 100% | 1818 |
| 100 | 100% | 1736 |
| 250 | 100% | 2255 |
| 500 | **67.4%** (163 fail) | 2967 |
| 1000 | **UNTESTED** | — |

Evidence: `raw/load-progressive-preview.json`

---

## Apple TestFlight + Google Play — remaining blockers

From `raw/mobile-release-blockers.json` (static + tooling; portals not accessed):

1. **CRITICAL / release-blocking (shared):** `alexis_job_queue` RLS disabled — anon readable. Fix requires owner-approved DB migration (not applied in this reconcile).
2. **Apple TestFlight**
   - `DEVELOPMENT_TEAM` empty/unset in `ios/SyNexusllc.xcodeproj` — signing/archive blocked until team ID configured
   - App Store Connect eligibility, provisioning profiles, privacy nutrition labels, review screenshots: **UNTESTED** (no portal access)
   - Capacitor/`com.synexus.app` tree present; `xcodebuild -list` OK for scheme `SyNexusllc`
3. **Google Play**
   - Companion `com.titanai.hera` **versionCode 17 / 1.15-hera** present
   - **No `.aab`** in workspace; Play upload package missing
   - Release `signingConfig` / `storeFile` **not configured** in-repo (debug APKs only under `releases/`)
   - Play Console listing, content rating, Data safety form: **UNTESTED**
4. **IAP / store billing:** RevenueCat/Stripe/Paddle absent by permanent policy — membership store compliance path **UNTESTED**
5. **Device E2E still open:** wake word, barge-in, companion phone install smoke, 2FA flows

---

## What was not done (by design)

- No live trading enablement  
- No paid SDK / plan additions  
- No RLS migration without owner DB approval  
- No force-push / baseline rollback  
- No SyNScan home section rewrite  
- No Playwright mid-product introduction for full UI click matrix  
