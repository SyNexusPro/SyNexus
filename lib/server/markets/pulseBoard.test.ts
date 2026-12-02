import { describe, expect, it } from "vitest";
import { mergePulsePrices, resolveBinancePair } from "./pulseBoard";

describe("pulseBoard", () => {
  it("maps known gecko ids to Binance USDT pairs", () => {
    expect(resolveBinancePair("bitcoin", "btc")).toBe("BTCUSDT");
    expect(resolveBinancePair("solana", "sol")).toBe("SOLUSDT");
    expect(resolveBinancePair("unknown-coin", "xyz")).toBe("XYZUSDT");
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

    expect(rows[0]?.priceSource).toBe("binance");
    expect(rows[0]?.priceUsd).toBe(111);
    expect(rows[0]?.change24hPct).toBe(4.5);
    expect(rows[1]?.priceSource).toBe("jupiter");
    expect(rows[1]?.priceUsd).toBe(77);
    expect(rows[2]?.priceSource).toBe("coingecko");
    expect(rows[2]?.priceUsd).toBe(3);
  });
});
