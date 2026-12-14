# SyNexus Pro — API inventory (measured)

Generated: 2026-12-14T09:43:32.932Z
Live trading: OFF · Alexis hard-off: ON

| Provider | Class | HTTP | ms | Hera | Alexis |
|---|---|---|---|---|---|
| helius | VERIFIED LIVE | 200 | 442 | yes | yes |
| alchemy | VERIFIED LIVE | 200 | 524 | yes | yes |
| birdeye | VERIFIED LIVE | 200 | 1331 | yes | yes |
| dexscreener | VERIFIED LIVE | 200 | 296 | yes | yes |
| rugcheck | VERIFIED LIVE | 200 | 724 | yes | yes |
| raydium | VERIFIED LIVE | 200 | 819 | yes | yes |
| jupiter | VERIFIED LIVE | 200 | 723 | yes | yes |
| nansen | FAILED | 422 | 743 | yes | yes |
| coingecko | VERIFIED LIVE | 200 | 387 | yes | yes |
| flux | VERIFIED LIVE | 200 | 656 | yes | yes |
| goplus | MISSING | — | — | yes | yes |
| pyth | VERIFIED LIVE | 200 | 657 | yes | yes |
| santiment | VERIFIED LIVE | 200 | 623 | yes | yes |
| coinalyze | VERIFIED LIVE | 200 | 417 | yes | yes |
| defillama | VERIFIED LIVE | 200 | 441 | yes | yes |
| openai_realtime | VERIFIED LIVE | 200 | 0 | yes | no |

## Counts
- VERIFIED LIVE: 14
- FAILED: 1
- MISSING: 1

- Environment variable presence alone is not VERIFIED LIVE — probes require HTTP success.
- GoPlus requires signed auth; classified NOT CONFIGURED/FAILED without a full signed probe in this script.
- OpenAI marked LIVE on key presence only (no realtime session opened to avoid cost).
- Secrets never written to this report.
