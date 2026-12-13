# DEX Screener Integration — Live API Report

Captured: 2026-12-09T23:15:26.978Z
Base URL: `https://api.dexscreener.com`
Live trading: **OFF**

## Summary: 11 passed / 0 failed / 11 total

| Result | Test | Detail |
| --- | --- | --- |
| PASS | base_reachability | HTTP 200 in 7459ms rows=26 |
| PASS | token_prices_liquidity_volume_txns | price=61.99 liq=14794536.51 vol24h=82466821.94 buys=34061 sells=43510 mcap=undefined |
| PASS | trading_pair_discovery | HTTP 200 pairs=30 solana=15 |
| PASS | token_profiles_latest | HTTP 200 rows=30 |
| PASS | trending_market_categories | HTTP 200 metas=18 |
| PASS | paid_token_boost_detection | latest=26 top=26 |
| PASS | orders_paid_status | HTTP 200 token=4nudep46jxo3zfFX17dtVGDSrw2PGGHuVioxXLbypump paidRows=3 |
| PASS | syn_mint_snapshot | HTTP 200 no Solana pairs (feed empty for SYN — not an API outage) |
| PASS | failover_latest_dex_tokens | HTTP 200 pairs=30 |
| PASS | token_pairs_endpoint | HTTP 200 pairs=30 |
| PASS | discovery_feeds | takeovers=4 updates=30 |

## Coverage wired in Titan

- Server client: `lib/server/market/dexscreener.ts` (cache, rate limit, failover)
- Cross-verify: `lib/server/market/crossVerify.ts` (DexScreener + Helius + Birdeye)
- Hera: researchAgents, intelSources, approved tool `dexscreener_market`, voice tools
- Alexis: briefing + modelRouter allow list
- SyNScan: DexScreener assist on gateway screen (never clearance)
- Dashboard / discovery / live token intel / launch watch: shared client paths

Official docs: https://docs.dexscreener.com/api/reference
