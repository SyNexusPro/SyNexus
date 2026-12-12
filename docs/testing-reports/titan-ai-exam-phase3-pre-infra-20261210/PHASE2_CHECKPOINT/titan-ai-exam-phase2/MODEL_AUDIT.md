# Phase 2 — AI Model & Environment Audit

**Date:** 2026-12-08  
**Repo SHA at Phase 1 freeze:** `6215d8c`  
**Live trading:** hard-off verified (`ALEXIS_LIVE_EXECUTION_HARD_OFF=true`)

## What Phase 1 actually used

| Role | Identifier | Source |
|---|---|---|
| Hera / Alexis exam subject | `gpt-4o` (`gpt-4o-2024-08-06`) | `.env.local` `HERA_OPENAI_MODEL=gpt-4o` override |
| Grader (requested) | `gpt-6.1-terra` | code default free tier |
| Grader (actual) | fell back to `gpt-4o` | exam harness used `max_tokens` (rejected by tip-of-line) |

Code defaults in `lib/server/hera/modelDefaults.ts` already pointed at tip-of-line (`gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-terra`). Env override suppressed them.

## Provider probe (this environment)

Using OpenAI Chat Completions with `max_completion_tokens` (required by newer models):

| Model ID | Chat API | Notes |
|---|---|---|
| `gpt-6.2-sol` | **OK** | Tip-of-line Hera/Alexis chat default |
| `gpt-6.2-astra` | **OK** | Reasoning default |
| `gpt-6.1-terra` | **OK** | Free / grader tier |
| `gpt-5.2` | **OK** | Available; not current SyNexus pin |
| `gpt-4.1` | **OK** | Strong prior generation |
| `gpt-4o` | **OK** | Phase 1 pin (older vs tip-of-line) |
| `gpt-realtime-2.1` / `gpt-live-1.1` | Not chat completions | Voice endpoints only |

**Finding:** Tip-of-line identifiers in code are real and callable. Phase 1 did **not** invent them — but the local env unintentionally kept Hera on `gpt-4o`, and the exam harness’s `max_tokens` parameter prevented tip-of-line grader use.

## Controlled comparison (sanity)

| Task | gpt-4o | gpt-6.2-sol |
|---|---|---|
| Ping / latency class | OK | OK |
| Provider support | Yes | Yes |
| SyNexus code default | Fallback only | **Primary** |
| Relative capability (vendor tip-of-line) | Prior gen | Current gen |

Cost note: tip-of-line chat is typically higher $/token than `gpt-4o-mini` free path; keep free tier on `gpt-6.1-terra` / env free pin.

## Remediation applied (Phase 2)

1. `.env.local`: `HERA_OPENAI_MODEL=gpt-6.2-sol` (prior `gpt-4o` left commented for rollback).
2. `.env.local`: `OPENAI_MODEL_PRO=gpt-6.2-sol`.
3. Exam harness: `max_completion_tokens` + sampling guard for gpt-5/6 family.
4. Production chat path already used `max_completion_tokens` (`api/_routes/titan/chat.ts`).

## Recommendation (owner)

- **Keep** `HERA_OPENAI_MODEL=gpt-6.2-sol` for Hera Pro / Alexis assist.
- **Keep** free tier on `OPENAI_MODEL_FREE=gpt-4o-mini` or migrate to `gpt-6.1-terra` when ready.
- **Do not** treat exam accuracy as trading edge or profitability.
- Rollback: uncomment `# HERA_OPENAI_MODEL=gpt-4o` and remove the tip pin.

## Discrepancy report (product naming)

- Implemented security product: **SyNScan** (not SyncScan). Canon documents this explicitly.
