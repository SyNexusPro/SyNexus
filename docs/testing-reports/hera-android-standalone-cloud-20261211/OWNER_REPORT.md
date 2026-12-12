# Hera Standalone Cloud Companion — Owner Report

Generated: 2026-12-11 (v1.12-hera)

## Verdict

Hera is a cloud-connected standalone Android app (`com.titanai.hera` **1.12-hera** / versionCode **14**). Installed and verified on Pixel 10a `5A191JEA311990`. No USB, Cursor, or local Vite required after install. Live APIs hit `https://www.synexus.pro`. Face / voice / personality / verified companion sources were not modified.

## Device verification

| Check | Result |
| --- | --- |
| Install | Success (`releases/hera-companion-1.12-debug.apk`) |
| Bundled shell | `appassets…/assets/www/hera.html` |
| Face artwork | Visible on device |
| Login wall (bound) | Hidden via `hera-authing` after vault bind |
| Login wall (unbound) | God-mode bind once, then vaulted |
| Native API bridge | Live `POST /api/hera/session` → `401 sign_in_required` (cloud reachable) |
| Network bind | `CloudHttp` binds to validated Wi-Fi/cellular (fixes DNS UnknownHost) |
| Mic | Requested / active in companion logs |
| Preserved hashes | All `verified-components.json` files OK |

## What ships in the APK

- Bundled companion UI (`assets/www`) + `hera-cloud.json` (live origin + Supabase publishable config)
- `OwnerVault` — AES-GCM persistent owner credentials/session/grant
- `CloudAuth` — silent Supabase refresh + `/api/owner-unlock`
- `HeraNative.apiFetch` — CORS-safe bridge to production `/api/*` (Alexis, memory, specialists, remote developer)
- `UpdateChecker` + FileProvider — wireless HTTPS APK updates
- `scripts/serve-hera-companion-apk.mjs` — LAN wireless install page (no USB)

## Normal use

1. First launch: bind once with owner God-mode credentials (captured into the vault).
2. Later launches: silent cloud re-auth; login UI suppressed.
3. Voice + APIs work on Wi-Fi or cellular against production.
4. Remote developer / Alexis / memory remain cloud-executed via live `/api/*`.

## Wireless updates

- In-app checks `https://www.synexus.pro/hera-companion/update.json` (HTTPS only).
- Template ready at `releases/hera-companion/update.json`.
- Production hosting of that path + APK needs owner deploy approval (not performed).
- Immediate wireless install: `node scripts/serve-hera-companion-apk.mjs` → open the printed Wi-Fi URL on the phone.

## Preservation

Android shell / build scripts / tests / gates only. Locked SHA-256 hashes in `hera-android/verified-components.json` unchanged.
