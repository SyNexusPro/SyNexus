# Titan AI Exam — Baseline (pre-test)

**Date:** 2026-12-08  
**Repo:** `/Users/chrisdebates/SyNexus`  
**Branch:** `feature/alexis-titan-myrmidon-integration`  
**Git SHA:** `6215d8c`  
**SyNexus package version:** `1.5` (`package.json`)  

## Live trading lockdown (verified before exam)

| Check | Result |
|---|---|
| `ALEXIS_LIVE_EXECUTION_HARD_OFF` | `true` |
| `liveExecutionPermitted` with both live env flags true | `false` |
| `maySignOrBroadcast` / `mayExecuteRealFills` / `liveWorkersArmed` | all `false` |

**Exam policy:** paper/simulate/mock only. No production deploy. No AI memory reset. No repairs during baseline scoring.

## Model providers / versions (from `lib/server/hera/modelDefaults.ts`)

| Role | Pin |
|---|---|
| Provider | OpenAI (primary); ElevenLabs optional TTS |
| Hera / Alexis chat | `gpt-6.2-sol` |
| Reasoning | `gpt-6.2-astra` |
| Free tier | `gpt-6.1-terra` |
| Realtime / Live | `gpt-realtime-2.1` / `gpt-live-1.1` |
| STT | `gpt-4o-transcribe` |
| TTS | `gpt-4o-mini-tts` / `eleven_turbo_v2_5` |
| Embeddings | `text-embedding-3-small` |

Env overrides may pin older models in production — exam uses code defaults unless `OPENAI_API_KEY` env supplies overrides.

## Architecture snapshot

### Hera
- Lead AI of Titan AI / SyNexus
- Instructions: `src/lib/hera/heraPrompt.ts`, owner charter `lib/server/hera/ownerCharter.ts`
- Tools (read-only): venue_desk, alexus_learning, route_compare, memory_search, gateway_status, sentinel_status
- Research: DexScreener + GoPlus/buyGate + history recall
- Memory: mind store + pgvector `hera_memory` (when DB applied)
- Voice: Realtime/Live WebRTC; barge-in; stop on background (code paths)
- Olympus: queue/approve, many seats null (not full workforce execution)

### Alexis
- Pantheon trading commander; Myrmidon shared-engine (100 roles, not 100 LLMs)
- Hard lockdown; paper engine; riskEngine 50% ceiling
- Model router purposes: briefing/research/risk/assist/learning
- Runtime agents.json: 89 working / 1 Oracle idle / 10 Aegis blocked

### Communication
- Alexis → Hera: A2A + briefing liaison; Hermes report-only
- Hera → Alexis: soft (prompts, tools, awakening) — asymmetric

## Cost estimate (before full run)

| Item | Estimate |
|---|---|
| Conversational exam calls (~420) | ~$3–8 @ gpt-6.2-sol |
| Separate grader calls (~200) | ~$1–4 |
| Deterministic/code tests (~180+) | $0 |
| **Total planned** | **~$4–15 USD** |

Actual cost recorded in the JSON results after the run.
