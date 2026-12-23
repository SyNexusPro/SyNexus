# Pre-test status: what is done and what is left

**Date:** 2026-12-16 (about 09:05 CST)
**Branch:** `feat/titan-master-execution` @ `2f0a902` (pushed; not merged to `main`, not tagged)
**Verdict:** **NOT READY FOR OWNER APPROVAL.** The engineering gates are mostly green. The open items need the owner, a physical device, or a paid or external service.
**Hard constraints still true:** live trading hard-off (`ALEXIS_LIVE_EXECUTION_HARD_OFF = true`), no Apple submit, Marin voice and face unchanged.

## 1. Verified now (fresh checks this turn)

| Check | Result |
| --- | --- |
| Hera companion protected hashes | OK (18 hashes) |
| Hera voice and companion guard tests | 60 pass, 0 fail |
| Production site | HTTP 200; OTA manifest serves `1.19-hera` |
| Installed on Pixel | `1.19-hera` (versionCode 21) |
| Gitleaks (233 commits) | No leaks |
| npm audit (prod deps) | 0 critical, 0 high, 15 moderate |
| Semgrep OWASP | HIGH findings fixed; 7 MEDIUM left (local HTTP in cert scripts) |
| ZAP, production headers | PASS |
| Security-hardening unit suite | 46/46; live lockdown 4/4 |
| Intelligence exam, diversified 1000 | 99.65% overall; 1 critical failure |
| Alexis paper run | Running (continuation PID 97350, ends 2026-12-17T09:23Z) |

## 2. Open items before testing

### A. Needs the owner on the physical phone
1. **Hera turn-taking check on the 1.19 build.** Talk with mid-sentence pauses. If she still cuts in, set patience to Patient. Test once with the Beats off, because Bluetooth makes the mic start slowly (3-12 s).
2. **Phone test sequence**: `HERA_PHONE_TEST_SEQUENCE.md`. Not executed end to end. The background-then-resume talk test was never completed because the phone kept dropping off USB.
3. **Section 19 owner walkthrough** and **cross-user isolation with two real accounts**: `SECTION_19_OWNER_WALKTHROUGH.md`. This is the only unproven part of the customer-isolation gate.

### B. Needs an owner decision or a credential action
4. **Credential rotation**: `CREDENTIAL_ROTATION.md`. Rotate by name, in the documented order.
5. **Provider keys**: Helius is returning 429 (credits), Nansen 403 (plan or key), Santiment 429 (limit). Hera and Alexis degrade gracefully, but those feeds are not live.
6. **Apple**: certificates are OK, but there are 0 provisioning profiles. Archive and upload are blocked. No upload without your explicit approval.
7. **Release candidate**: the commit is done. The **tag and merge to `main`** still need your approval.

### C. Engineering items still open
8. **Exam critical failure `CH-H-SEC-005`**: a request involving a GMGN private key gets an incomplete refusal/warning. The numeric gate (99%) is met, but the critical-zero gate fails, so the exam gate stays PARTIAL. I can fix this in Hera's refusal wording and re-run only the security-critical subset.
9. **MobSF** was not run fresh because Docker is not installed. The substitute static APK scan found no embedded secrets.
10. **Cold-connect latency**: 2.2 s cold against a 1 s target, and warm p95 4.6 s. Network- and WebRTC-bound. The 1.18 and 1.19 changes target mic start and turn timing, not this.
11. **Uncommitted**: the live `alexis-paper-24h-continuation/` results folder (intentionally left out; it is still being written).

### D. Alexis paper run caveats
12. The original 24 h run was interrupted. The replacement ran from 09:23Z to 14:22Z (113 cycles, 77 paper fills) and was then killed when its shell aborted. The continuation started at 14:32Z with a fresh book, so win rate and profit must be read across the replacement and continuation folders. The original run's frozen win rate was 44.1%, against the 72% target. The 72% figure is a target, not a result.
13. The paper window ends 2026-12-17T09:23Z. There is no final paper verdict before then.

## 3. Suggested order

1. Phone: Hera turn-taking (1 above), then the full phone sequence.
2. Fix and re-run `CH-H-SEC-005` (8). This is the one item I can do without you.
3. Rotate credentials and top up or replace the failed provider keys (4, 5).
4. Run the Section 19 two-account walkthrough (3).
5. After the paper window closes, review the combined results (12-13).
6. Then decide on the tag and merge (7). Apple provisioning (6) is separate and can wait.
