# Hera / SyNexus Full Audit — 2026-12-11

Branch: `upgrade/alexis-five-agent-20261211` @ `636679b`  
Companion: **1.13-hera** / versionCode **15**  
Device: **not connected**

## Scorecard

| Requirement | Status | Notes |
| --- | --- | --- |
| Standalone APK (no USB/Cursor/Vite after install) | Built | `releases/hera-companion-1.13-debug.apk` |
| Live backend `www.synexus.pro` | Wired | Bundled shell + native API bridge + CloudHttp |
| Persistent owner vault / silent re-auth | Coded | OwnerVault + CloudAuth; needs device bind once |
| No login wall in normal use | Coded, unproven on device | Retries + hera-authing; phone offline |
| Face circle / orb removed | Coded, unproven on device | native-android animation kill + wake ::after hide |
| Eye blinks restored | Coded, unproven on device | companion forces reducedMotion=false |
| Voice / Marin / barge-in | Coded, unproven on device | Marin path unchanged; needs auth + live session |
| Wireless in-app updates (production) | Not hosted | SPA HTML returned for `/hera-companion/*` |
| Wireless LAN install | Ready | `http://192.168.1.188:8787` while serve runs |
| Preserve face/voice locked files | OK | PRESERVE_OK |
| Live trading hard-off | OK | `ALEXIS_LIVE_EXECUTION_HARD_OFF=true` |
| Unit/regression gates | OK | 10/10 companion tests; forward-only gate pass |
| On-device voice/circle verification | **BLOCKED** | No adb device |

## Done in code

- Cloud standalone Android shell: vault, silent auth, API bridge, DNS bind, update checker
- Circle/blink regression repair in `index.css`, `hologramPerf.ts`, `OwnerHera.tsx`, MainActivity inject
- Checkpoint under `checkpoint/hera-android-pre-regression-repair-20261211/`
- Local update manifest template at `releases/hera-companion/update.json`

## Still needed (priority order)

1. **Reconnect phone** → install 1.13 → verify: no circle, blinks, Marin speech, barge-in, no repeated login after one bind  
2. **One God-mode bind** on device so vault can silent-auth afterward  
3. **Owner-approved production publish** of real `update.json` + APK under `/hera-companion/` (currently SPA fallback, not binary)  
4. Optional: commit/checkpoint the uncommitted Hera Android + repair files (not done; ask first)  
5. Alexis performance upgrade remains `promote=false` / OOS unprofitable — separate from Hera; live trading stays off  

## Alexis (same branch, not Hera)

Walk-forward did **not** promote. Do not treat trading upgrades as shippable.
