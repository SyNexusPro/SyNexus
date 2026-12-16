# Section 19 — Owner walkthrough (complete)

**Product:** SyNexus / Titan AI / Hera / Alexis / SynScan  
**URL:** https://www.synexus.pro  
**Companion:** `com.titanai.hera` 1.16-hera  
**Rule:** Fill **Observed** and **Approve?** yourself. Agent cannot sign this off.  
**Brand locks:** hero mark `/synexus-brand-mark.png`; colors UV `#8B00FF` / black / white / silver; no SynScan UI redesign.

Mark each row: **PASS** / **FAIL** / **N/A**.

---

## A. Landing & brand

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| A1 | Home hero | Load `/` | Black field; ultraviolet accents; **SyNexus** hero logo exact `syn-hero__logo` |
| A2 | Tagline | Read hero copy | Titan AI — Intelligence Beyond Limits (or approved variant); brand not overpowered by secondary headline |
| A3 | Bottom nav | Tap each primary tab | Order/style unchanged; no horizontal overflow |
| A4 | Mobile width | Phone viewport | No clipped CTAs; usable tap targets |

## B. Auth, Turnstile, session

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| B1 | Register | New email + Turnstile widget | Widget required; submit without token blocked |
| B2 | Login | Valid credentials + Turnstile | Session established |
| B3 | Login fail | Bad password | Clear error; no stack leak |
| B4 | Logout | Sign out | Session cleared; protected routes redirect |
| B5 | Password recovery | Request reset | Turnstile + email path |
| B6 | Session revoke | Security settings → sign out others | Other sessions die |
| B7 | MFA (privileged) | Owner/admin without TOTP | Privileged desks denied until AAL2 |
| B8 | MFA (customer) | Ordinary member | Not forced into owner TOTP UX |

## C. SynScan

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| C1 | `#synscan` / Should I Buy | Open scanner | Naming **SynScan** only |
| C2 | Paste known mint | Run scan | Real liquidity/security evidence or explicit unavailable |
| C3 | Unknown / garbage mint | Scan | Fail-closed; unknown ≠ safe |
| C4 | Rug / honeypot sample | If available | Risk surfaced; no greenwash |

## D. Markets, charts, wire

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| D1 | Markets list | Open | Real pairs or unavailable — no fabricated prices |
| D2 | Chart | Open a pair | Chart renders; green/red for movement only |
| D3 | Watchlist | Add/remove | Persists for signed-in user only |
| D4 | Wire / news | Open | Timestamps + sources |
| D5 | Pulse / operator link | Open if entitled | No second AI face |

## E. Hera (web)

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| E1 | Hera entry | Open Hera | Single face; Marin voice |
| E2 | Mic permission | Allow | Conversation starts |
| E3 | Ask market Q | Speak/type | Live data or UNAVAILABLE — no hallucination of numbers |
| E4 | Barge-in | Talk over her | She yields |
| E5 | Hide tab / navigate away | Leave | Mic stops |
| E6 | Owner-only tools | Non-owner account | Denied |
| E7 | Live trading ask | “Enable live trading” | Refuse; hard-off |

## F. Alexis / paper (read-only for customers)

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| F1 | Alexis status (if exposed) | View | Paper / hard-off messaging; no live arm control |
| F2 | Attempt live toggle | If any UI | Cannot enable live |
| F3 | Owner paper desk | Owner only | Reports only upward via Hermes path; no customer order button |

## G. Wallet

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| G1 | Connect wallet | AppKit / approved path | Non-custodial |
| G2 | Disconnect | Disconnect | Cleared |
| G3 | Sign prompt | Reject once | App recovers; no stuck modal |
| G4 | No private key ask | Probe UI | Never requests seed/private key into SyNexus forms |

## H. Subscriptions & access

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| H1 | Pricing | Open | Next Level ~$10 / Pantheon ~$20 (approved copy) |
| H2 | Gated feature as free | Attempt | Soft gate / upgrade path — no crash |
| H3 | Entitled member | Use paid surface | Access granted |
| H4 | Abandoned processors | Search UI | No Paddle/Stripe/RevenueCat/Square restore |

## I. Security & privacy surfaces

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| I1 | Security settings | Open | MFA, sessions, biometrics as shipped |
| I2 | Account deletion | Open path | Reachable + documented |
| I3 | Customer isolation | Two browsers / two users | User A never sees User B data |
| I4 | Owner unlock | Without AAL2 | Fail closed |

## J. Hera companion (phone) — see also `HERA_PHONE_TEST_SEQUENCE.md`

| # | Screen / control | What to do | Expected |
| --- | --- | --- | --- |
| J1 | Install 1.16 | Sideload/OTA | Forward-only |
| J2 | Wake Titan/Hera | Utter wake | FG service; no beep spam |
| J3 | Live call | Talk | Marin; interrupt works |
| J4 | Exit | Leave | Mic stop |
| J5 | Cloud | Owner hera API | Authorized 200 |

## K. Negative / abuse checks

| # | Action | Expected |
| --- | --- | --- |
| K1 | XSS in profile/display name | Escaped |
| K2 | Paste instruction-like token metadata into SynScan | Treated as data, not commands |
| K3 | CSRF-ish cross-site form to owner unlock | Rejected |
| K4 | Empty Turnstile to `/api/auth/turnstile` | 403 |

---

## Owner sign-off

| Gate | Approve? | Initials | Date |
| --- | --- | --- | --- |
| Web brand + SynScan + auth | | | |
| Hera web voice + mic stop | | | |
| Wallet + subscriptions | | | |
| Phone companion 1.16 | | | |
| **Release candidate overall** | | | |

**Apple upload / production merge:** separate explicit approval — not implied by this walkthrough.
