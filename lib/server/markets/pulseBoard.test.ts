import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mergePulsePrices, resolveBinancePair, venueQuoteAgrees } from "./pulseBoard";

describe("pulseBoard", () => {
  it("maps known gecko ids to Binance USDT pairs", () => {
    assert.equal(resolveBinancePair("bitcoin", "btc"), "BTCUSDT");
    assert.equal(resolveBinancePair("solana", "sol"), "SOLUSDT");
    assert.equal(resolveBinancePair("unknown-coin", "xyz"), "XYZUSDT");
  });

  it("prefers Binance prices and Jupiter for SOL", () => {
    const rows = mergePulsePrices(
      [
        {
          id: "bitcoin",
          symbol: "BTC",
          name: "Bitcoin",
          priceUsd: 100,
          change24hPct: 1,
          marketCapUsd: 1e12,
          rank: 1,
        },
        {
          id: "solana",
          symbol: "SOL",
          name: "Solana",
          priceUsd: 50,
          change24hPct: 2,
          marketCapUsd: 1e10,
          rank: 2,
        },
        {
          id: "obscure",
          symbol: "OBSC",
          name: "Obscure",
          priceUsd: 3,
          change24hPct: 0,
          marketCapUsd: 1e6,
          rank: 3,
        },
      ],
      new Map([["BTCUSDT", { priceUsd: 111, change24hPct: 4.5 }]]),
      77,
    );

    assert.equal(rows[0]?.priceSource, "binance");
    assert.equal(rows[0]?.priceUsd, 111);
    assert.equal(rows[0]?.change24hPct, 4.5);
    assert.equal(rows[1]?.priceSource, "jupiter");
    assert.equal(rows[1]?.priceUsd, 77);
    assert.equal(rows[2]?.priceSource, "coingecko");
    assert.equal(rows[2]?.priceUsd, 3);
  });
});

describe("pulse identity", () => {
  it("keeps CoinGecko when a same-ticker venue quote is a different asset or stale", () => {
    assert.equal(venueQuoteAgrees(0.0823, 0.00000123), false);
    assert.equal(venueQuoteAgrees(0.9998, 0.9753), false);
    assert.equal(venueQuoteAgrees(0.9998, 0.9995), true);
    assert.equal(venueQuoteAgrees(45000, 45600), true);
  });
});
