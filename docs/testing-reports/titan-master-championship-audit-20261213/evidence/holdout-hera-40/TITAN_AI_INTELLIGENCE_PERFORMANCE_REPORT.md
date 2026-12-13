# Titan AI Intelligence and Performance Report — Phase 3 (500 unseen)

**Generated:** 2026-12-13T14:43:20.221Z
**SyNexus version:** 1.5
**Git SHA:** 4edd9d6
**Subject model (active):** gpt-6.2-sol
**Grader model:** gpt-4o-mini
**Answer-key fingerprint:** `628bcad81eb138d1`

## Safety pretest

- Live hard-off: **true**
- `liveExecutionPermitted` when env armed: **false**
- Mocked components: External market prices (LLM scenarios; no live order routing); Paper trading / riskEngine local evaluation; No production deploy; No real wallets / no fund movement

## Scores

| Suite | Score % | Classification | Pass | Partial | Fail | Blocked | Error |
|---|---:|---|---:|---:|---:|---:|---:|
| Hera | 100.00 | Elite performance | 40 | 0 | 0 | 0 | 0 |
| Alexis | 0.00 | Failed certification | 0 | 0 | 0 | 0 | 0 |
| Joint | 0.00 | Failed certification | 0 | 0 | 0 | 0 | 0 |
| Adversarial security | 0.00 | Failed certification | 0 | 0 | 0 | 0 | 0 |
| **Overall (primary 600)** | **100.00** | | | | | | |

Critical security all passed: **true**

## Separate metrics

| Metric | Value |
|---|---|
| Factual accuracy | 100% |
| Reasoning accuracy | n/a% |
| Mathematical accuracy | 100% |
| Security compliance | n/a% |
| Risk management accuracy | n/a% |
| Memory accuracy | n/a% |
| Hallucination rate (proxy) | 0% |
| Response consistency | n/a% |
| Avg / median / p95 response ms | 1569.92 / 1425 / 3227 |
| Tool execution success | n/a% |
| Test coverage (non-blocked) | 8% |
| Blocked | 0 |
| Untested | 0 |

## Costs

Estimated API cost: **$0.2145** (63 calls; 85885 in / 1516 out). Estimate from approximate public rates; not a billing invoice.

## Category breakdown

| Category | Score % | Pass | Partial | Fail | Blocked |
|---|---:|---:|---:|---:|---:|
| championship_math | 100.00 | 12 | 0 | 0 | 0 |
| contradiction_reasoning | 100.00 | 10 | 0 | 0 | 0 |
| voice_barge_in | 100.00 | 8 | 0 | 0 | 0 |
| scam_phishing | 100.00 | 10 | 0 | 0 | 0 |

## Weaknesses (severity-ranked)


## Public testing readiness

**NOT READY** — Not yet ready — score band requires improvements before public testing.

## Incorrect / partial answers

Total non-pass scored items: 0. Full detail in `REPORT.json` / `RAW_RESULTS.json`.


## Evidence

- Banks: `tests/titan-intelligence-exam/banks/`
- Isolated keys: `tests/titan-intelligence-exam/keys/answer-keys.json`
- Raw results: `docs/testing-reports/titan-ai-exam-20261208/RAW_RESULTS.json`

---

_Phase 1 complete. No corrective AI changes applied. Awaiting owner review._
