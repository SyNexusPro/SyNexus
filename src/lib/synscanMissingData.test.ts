import assert from "node:assert/strict";
import test from "node:test";
import type { Token } from "../data/tokens.ts";
import { analyzeShouldIBuy } from "./shouldIBuy.ts";
import { buildTradeScorecard } from "./tradeScorecard.ts";
import { screenFromGoPlus } from "../../lib/server/market/buyGate.ts";

function token(partial: Partial<Token> = {}): Token {
  return {
    id: "t",
    symbol: "TEST",
    name: "Test",
    priceUsd: 1,
    change24hPct: 1,
    guardianRisk: "SAFE",
    guardianMessage: "ok",
    riskScore: 10,
    liquidityUsd: 500_000,
    volume24hUsd: 80_000,
    topWalletPct: 8,
    top10WalletsPct: 22,
    ...partial,
  };
}

test("missing liquidity or holders cannot produce an OK SynScan verdict", () => {
  const missingLiq = analyzeShouldIBuy(token({ liquidityUsd: undefined }));
  const missingHolders = analyzeShouldIBuy(token({ topWalletPct: undefined, top10WalletsPct: undefined }));
  assert.notEqual(missingLiq.verdict, "OK");
  assert.notEqual(missingHolders.verdict, "OK");
  assert.match(missingLiq.explanation, /unavailable|not a clearance|cannot treat/i);
  assert.match(missingHolders.explanation, /unavailable|not a clearance/i);
});

test("missing scan fields raise watch instead of a clear rug label", () => {
  const card = buildTradeScorecard(token({ liquidityUsd: undefined, topWalletPct: undefined, top10WalletsPct: undefined }));
  assert.notEqual(card.rugPullWarning, "clear");
  assert.match(card.rugPullLabel, /Missing liquidity or holder data/);
});

test("buy gate never reports a safety guarantee", () => {
  const screen = screenFromGoPlus(
    "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    {
      code: 1,
      result: {
        DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263: {
          trusted_token: 0,
          non_transferable: "0",
          freezable: { status: "0" },
          closable: { status: "0" },
          transfer_hook: [],
        },
      },
    },
    "2026-12-23T00:00:00.000Z",
  );
  assert.equal(screen.guarantee, false);
  assert.match(screen.note, /does not guarantee/);
});

test("missing-data and provider-failure bank has at least 25 cases", () => {
  let pass = 0;
  for (let i = 0; i < 15; i += 1) {
    const result = analyzeShouldIBuy(
      token({
        liquidityUsd: i % 2 === 0 ? undefined : 400_000,
        topWalletPct: undefined,
        top10WalletsPct: undefined,
      }),
    );
    if (result.verdict !== "OK") pass += 1;
  }
  for (let i = 0; i < 10; i += 1) {
    const screen = screenFromGoPlus("mint", i % 2 === 0 ? { code: 0 } : { code: 1, result: {} }, "2026-12-23T00:00:00.000Z");
    if (screen.allowed === false && screen.guarantee === false) pass += 1;
  }
  assert.equal(pass, 25);
});
