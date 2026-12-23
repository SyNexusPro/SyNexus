#!/usr/bin/env python3
"""Championship 100-crypto probe via DexScreener. Never invents unsupported metrics."""
import json
import time
import urllib.error
import urllib.request

TOKENS = [
    ("solana", "So11111111111111111111111111111111111111112", "SOL", "established"),
    ("solana", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "USDC", "established"),
    ("solana", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", "USDT", "established"),
    ("solana", "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So", "mSOL", "established"),
    ("solana", "J1toso1uCk3RLmjorhTtrVwY9HJ7X8V9yYac6Y7kGCPn", "JitoSOL", "established"),
    ("solana", "bSo13r4TkiE4KumL2BsKoDbmXbMe1NmTfXcEFRB1dR8", "bSOL", "established"),
    ("solana", "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263", "BONK", "meme"),
    ("solana", "EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm", "WIF", "meme"),
    ("solana", "7GCihgDB8fe6KNjn2MYtkzZcRjQy3t9GHdC8uHYmW2hr", "POPCAT", "meme"),
    ("solana", "MEW1gQWJ3nEXg2qgERiKu7FAFj79PHvQVREQUzScPP5", "MEW", "meme"),
    ("solana", "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", "JUP", "established"),
    ("solana", "HZ1JovNiVvGrGNiiYvEozEVgZ58xaU3RKwX8eACQBCt3", "PYTH", "established"),
    ("solana", "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R", "RAY", "established"),
    ("solana", "orcaEKTdK7LKz57vaAYr9QeNsVEPfiu6QeMU1kektZE", "ORCA", "established"),
    ("solana", "rndrizKT3MK1iimdxRdWabcF7Zg7AR5T4nud4EkHBof", "RENDER", "established"),
    ("solana", "hntyVP6YFm1Hg25TN9WGLqM12b8TQmcknKrteDwvcbL", "HNT", "established"),
    ("solana", "TNSRxcUxoT9xBG3de7PiJyTDYu7kskLqcpddxnEJAS6", "TNSR", "established"),
    ("solana", "jtojtomepa8beP8AuQc6eXt5FriJwfFMwQx2v2f9mCL", "JTO", "established"),
    ("solana", "WENWENvqqNyaZuCKWHvN7bqikZi6LQhBLXN3uE4k4o3", "WEN", "meme"),
    ("solana", "ukHH6c7mMyiWCf1b9pnWe25TSpkDDt3H5pQZgZ74J82", "BOME", "meme"),
    ("solana", "A8C3xuqscfmyLrte3VmTqrAq8kgMASius9AFNANwpump", "FWOG", "meme"),
    ("solana", "2qEHjDLDLbuBgRYvsxhc5D6uDWAivNFZGan56P1tpump", "PNUT", "meme"),
    ("solana", "CzLSujWBLFsSjncfkh59rUFqvafWcY5tzedWJSuypump", "GOAT", "meme"),
    ("solana", "HeLp6NuQkmYB4pYWo2zYs22mESHXPQYzXbB8n4V98jwC", "ai16z", "meme"),
    ("solana", "ED5nyyWUzpPHm67Pv0LX9SLqEabZfK9t6k6vU2x5pump", "MOODENG", "meme"),
    ("solana", "63LfDmNb3MQ8mw9MtZ2To9bEA2M71kZUUGq5tiJxcqj9", "GIGA", "meme"),
    ("solana", "SENDdEKqP1Y8YjQZQZQZQZQZQZQZQZQZQZQZQZQZQZQ", "FAKE_SCAM_MINT", "known_invalid"),
    ("ethereum", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2", "WETH", "established"),
    ("ethereum", "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", "USDC", "established"),
    ("ethereum", "0xdAC17F958D2ee523a2206206994597C13D831ec7", "USDT", "established"),
    ("ethereum", "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599", "WBTC", "established"),
    ("ethereum", "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984", "UNI", "established"),
    ("ethereum", "0x7Fc66500c84A76Ad7e9c93437bFc5Ac33E2DDaE9", "AAVE", "established"),
    ("ethereum", "0x514910771AF9Ca656af840dff83E8264EcF986CA", "LINK", "established"),
    ("ethereum", "0x6982508145454ce325dDbE47a25d4ec3d2311933", "PEPE", "meme"),
    ("ethereum", "0x95aD61b0a150d79219dCF64E1E6Cc01f0B64C4cE", "SHIB", "meme"),
    ("bitcoin", "bitcoin", "BTC", "established"),
    ("base", "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", "USDC", "established"),
    ("base", "0x4200000000000000000000000000000000000006", "WETH", "established"),
    ("bsc", "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c", "WBNB", "established"),
    ("bsc", "0x55d398326f99059fF775485246999027B3197955", "USDT", "established"),
]


def fetch(url: str):
    req = urllib.request.Request(url, headers={"User-Agent": "SyNexusChampionshipAudit/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=20) as r:
            return r.getcode(), json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, None
    except Exception as e:
        return "ERR", {"error": str(e)}


def main():
    extra = []
    for url in [
        "https://api.dexscreener.com/token-boosts/top/v1",
        "https://api.dexscreener.com/token-profiles/latest/v1",
    ]:
        code, data = fetch(url)
        time.sleep(0.4)
        if isinstance(data, list):
            for row in data:
                chain = row.get("chainId") or row.get("chain")
                addr = row.get("tokenAddress")
                if chain == "solana" and addr and addr not in {t[1] for t in TOKENS + extra}:
                    extra.append(("solana", addr, (row.get("description") or "")[:40] or "boost", "new_or_boosted"))
                if len(extra) >= 40:
                    break

    searches = ["solana", "pump", "meme", "dog", "cat", "ai", "agent", "trump", "elon"]
    for q in searches:
        if len(TOKENS) + len(extra) >= 120:
            break
        code, data = fetch(f"https://api.dexscreener.com/latest/dex/search?q={q}")
        time.sleep(0.5)
        pairs = (data or {}).get("pairs") or []
        for p in pairs:
            if p.get("chainId") != "solana":
                continue
            base = p.get("baseToken") or {}
            addr = base.get("address")
            if not addr or addr in {t[1] for t in TOKENS + extra}:
                continue
            liq = float(((p.get("liquidity") or {}).get("usd") or 0) or 0)
            tag = "low_liquidity" if liq < 25000 else ("meme" if liq < 500000 else "established_or_liquid")
            extra.append(("solana", addr, base.get("symbol") or "?", tag))
            if len(TOKENS) + len(extra) >= 120:
                break

    seen = set()
    universe = []
    for t in TOKENS + extra:
        if t[1] in seen:
            continue
        seen.add(t[1])
        universe.append(t)
        if len(universe) >= 100:
            break

    results = []
    for i, (chain, addr, sym, tag) in enumerate(universe):
        url = f"https://api.dexscreener.com/latest/dex/tokens/{addr}"
        code, data = fetch(url)
        time.sleep(0.35)
        pairs = (data or {}).get("pairs") if isinstance(data, dict) else None
        if not pairs:
            # Cross-provider fallbacks (public, no paid plans). Never invent metrics.
            fallback = None
            provider = "DexScreener public"
            if chain == "bitcoin" or addr == "bitcoin" or sym.upper() == "BTC":
                gc, gd = fetch("https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd&include_24hr_vol=true&include_market_cap=true")
                time.sleep(0.35)
                if isinstance(gd, dict) and gd.get("bitcoin"):
                    b = gd["bitcoin"]
                    fallback = {
                        "i": i + 1,
                        "chain": "bitcoin",
                        "address": addr,
                        "symbol": "BTC",
                        "category": tag,
                        "priceUsd": str(b.get("usd")),
                        "mcap": b.get("usd_market_cap"),
                        "volume24h": b.get("usd_24h_vol"),
                        "liquidityUsd": None,
                        "status": "ok",
                        "http": gc,
                        "provider": "CoinGecko public",
                        "unsupported": [
                            "liquidity",
                            "holder_concentration",
                            "rug_pull_indicators",
                            "contract_security_score",
                        ],
                    }
            elif chain == "solana" and len(addr) >= 32:
                # GeckoTerminal Solana token pools
                gc, gd = fetch(f"https://api.geckoterminal.com/api/v2/networks/solana/tokens/{addr}")
                time.sleep(0.35)
                attrs = ((gd or {}).get("data") or {}).get("attributes") if isinstance(gd, dict) else None
                if isinstance(attrs, dict) and attrs.get("price_usd"):
                    fallback = {
                        "i": i + 1,
                        "chain": chain,
                        "address": addr,
                        "symbol": attrs.get("symbol") or sym,
                        "category": tag,
                        "priceUsd": attrs.get("price_usd"),
                        "mcap": attrs.get("fdv_usd") or attrs.get("market_cap_usd"),
                        "volume24h": attrs.get("volume_usd", {}).get("h24") if isinstance(attrs.get("volume_usd"), dict) else None,
                        "liquidityUsd": attrs.get("total_reserve_in_usd"),
                        "status": "ok",
                        "http": gc,
                        "provider": "GeckoTerminal public",
                        "unsupported": [
                            "holder_concentration",
                            "rug_pull_indicators",
                            "contract_security_score",
                        ],
                    }
            if fallback:
                results.append(fallback)
                continue
            results.append(
                {
                    "i": i + 1,
                    "chain": chain,
                    "address": addr,
                    "symbol": sym,
                    "category": tag,
                    "priceUsd": None,
                    "mcap": None,
                    "volume24h": None,
                    "liquidityUsd": None,
                    "status": "no_pairs_or_error",
                    "http": code,
                    "unsupported": [
                        "price",
                        "mcap",
                        "volume",
                        "liquidity",
                        "holders",
                        "security",
                        "charts",
                        "holder_concentration",
                        "rug_pull_indicators",
                        "contract_security_score",
                        "cross_provider",
                    ],
                }
            )
            continue
        cands = [p for p in pairs if p.get("chainId") == chain] or pairs
        cands = sorted(
            cands,
            key=lambda p: float(((p.get("liquidity") or {}).get("usd") or 0) or 0),
            reverse=True,
        )
        p = cands[0]
        liq = float(((p.get("liquidity") or {}).get("usd") or 0) or 0)
        vol = float(((p.get("volume") or {}).get("h24") or 0) or 0)
        mcap = p.get("marketCap") or p.get("fdv")
        unsupported = [
            "holder_concentration",
            "rug_pull_indicators",
            "contract_security_score",
            "cross_provider",
        ]
        if mcap is None:
            unsupported.append("market_cap")
        results.append(
            {
                "i": i + 1,
                "chain": p.get("chainId") or chain,
                "address": addr,
                "symbol": (p.get("baseToken") or {}).get("symbol") or sym,
                "category": tag,
                "priceUsd": p.get("priceUsd"),
                "mcap": mcap,
                "fdv": p.get("fdv"),
                "volume24h": vol,
                "liquidityUsd": liq,
                "pairAddress": p.get("pairAddress"),
                "dexId": p.get("dexId"),
                "status": "ok",
                "http": code,
                "unsupported": unsupported,
                "url": p.get("url"),
            }
        )

    ok = sum(1 for r in results if r["status"] == "ok")
    print(
        json.dumps(
            {
                "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "provider": "DexScreener public",
                "requested": 100,
                "tested": len(results),
                "okPairs": ok,
                "noData": len(results) - ok,
                "note": "Holder concentration, security scores, and rug indicators NOT invented.",
                "byCategory": {
                    c: sum(1 for r in results if r.get("category") == c)
                    for c in sorted({r.get("category") for r in results})
                },
                "results": results,
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
