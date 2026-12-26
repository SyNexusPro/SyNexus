/**
 * Live token-identity integrity checks against public market providers.
 * A provider response is accepted only when chain + contract/mint match the request.
 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CANONICAL_OTHER, CANONICAL_SOLANA } from "../../src/lib/token/canonicalTokens.data.ts";
import {
  addressesMatch,
  coinGeckoContractMatches,
  geckoPoolMatchesMint,
  providerPairMatchesToken,
  tokenIdentityKey,
} from "../../src/lib/token/tokenIdentity.ts";

const SYNEXUS = "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump";
const SYNAPSE_ETH = "0x0f2d719407fdbeff09d87557abb7232601fd9f29";
const SYNAPSE_SOL_COPY = "F3fYSMoTc7rDnmDVNDW4zj5VTDiujUxQqR1ggn9kowAU";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";

const DEX_CHAIN: Record<string, string> = {
  solana: "solana",
  ethereum: "ethereum",
  base: "base",
  "binance-smart-chain": "bsc",
  bsc: "bsc",
  "polygon-pos": "polygon",
  polygon: "polygon",
  "arbitrum-one": "arbitrum",
  arbitrum: "arbitrum",
  "optimistic-ethereum": "optimism",
  optimism: "optimism",
  avalanche: "avalanche",
};

type DexPair = {
  chainId?: string;
  pairAddress?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  quoteToken?: { address?: string; symbol?: string };
};

async function getJson(url: string): Promise<{ status: number; json: unknown }> {
  let lastStatus = 0;
  let lastJson: unknown = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const response = await fetch(url, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
    lastStatus = response.status;
    lastJson = await response.json().catch(() => null);
    if (response.status !== 429) return { status: lastStatus, json: lastJson };
    await sleep(3000 * (attempt + 1));
  }
  return { status: lastStatus, json: lastJson };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("live token identity integrity", () => {
  it("does not treat CoinGecko ticker SYN as SyNexus", async () => {
    const search = await getJson("https://api.coingecko.com/api/v3/search?query=SYN");
    assert.equal(search.status, 200);
    const coins = ((search.json as { coins?: Array<{ id?: string; symbol?: string }> }).coins ?? []).filter(
      (coin) => (coin.symbol || "").toUpperCase() === "SYN",
    );
    assert.ok(coins.some((coin) => coin.id === "synapse-2"));

    const contract = await getJson(`https://api.coingecko.com/api/v3/coins/solana/contract/${SYNEXUS}`);
    if (contract.status === 200) {
      const platforms = (contract.json as { platforms?: Record<string, string> }).platforms;
      assert.equal(coinGeckoContractMatches("solana", SYNEXUS, platforms), true);
      assert.notEqual((contract.json as { id?: string }).id, "synapse-2");
    } else {
      assert.equal(contract.status, 404);
    }

    const synapse = await getJson(
      `https://api.coingecko.com/api/v3/coins/ethereum/contract/${SYNAPSE_ETH}`,
    );
    assert.equal(synapse.status, 200);
    const synapseBody = synapse.json as { id?: string; platforms?: Record<string, string>; description?: { en?: string } };
    assert.equal(synapseBody.id, "synapse-2");
    assert.equal(coinGeckoContractMatches("ethereum", SYNAPSE_ETH, synapseBody.platforms), true);
    assert.equal(coinGeckoContractMatches("solana", SYNEXUS, synapseBody.platforms), false);
    assert.match(synapseBody.description?.en || "", /Synapse/i);
  });

  it("keeps DexScreener SYN search results from substituting for the SyNexus mint", async () => {
    const search = await getJson("https://api.dexscreener.com/latest/dex/search/?q=SYN");
    assert.equal(search.status, 200);
    const pairs = ((search.json as { pairs?: DexPair[] }).pairs ?? []) as DexPair[];
    const synPairs = pairs.filter((pair) => (pair.baseToken?.symbol || "").toUpperCase() === "SYN");
    assert.ok(synPairs.length >= 1);
    for (const pair of synPairs) {
      assert.equal(
        providerPairMatchesToken({ chain: pair.chainId || "", address: SYNEXUS }, pair, "either"),
        false,
      );
    }
    assert.ok(synPairs.some((pair) => addressesMatch("solana", pair.baseToken?.address, SYNAPSE_SOL_COPY) || pair.chainId !== "solana"));
  });

  it("verifies at least 100 tokens by exact chain and contract across providers", async () => {
    const solana = Object.entries(CANONICAL_SOLANA)
      .slice(0, 80)
      .map(([symbol, row]) => ({ chain: "solana", address: row.mint, symbol, name: row.name }));
    const others = Object.entries(CANONICAL_OTHER)
      .filter(([, row]) => Boolean(row.address))
      .slice(0, 20)
      .map(([symbol, row]) => ({
        chain: DEX_CHAIN[row.chain] || row.chain,
        address: row.address as string,
        symbol,
        name: row.name,
      }));

    const latest = await getJson("https://api.dexscreener.com/token-profiles/latest/v1");
    const fresh = (Array.isArray(latest.json) ? latest.json : [])
      .filter((row: { chainId?: string; tokenAddress?: string }) => row.chainId && row.tokenAddress)
      .slice(0, 15)
      .map((row: { chainId: string; tokenAddress: string }) => ({
        chain: row.chainId.toLowerCase(),
        address: row.tokenAddress,
        symbol: "NEW",
        name: "newly launched",
      }));

    const tokens = [
      { chain: "solana", address: SYNEXUS, symbol: "SYN", name: "SyNexus" },
      { chain: "solana", address: SYNAPSE_SOL_COPY, symbol: "SYN", name: "Synapse Solana copy" },
      { chain: "ethereum", address: SYNAPSE_ETH, symbol: "SYN", name: "Synapse" },
      { chain: "solana", address: BONK, symbol: "BONK", name: "Bonk" },
      ...solana,
      ...others,
      ...fresh,
    ];

    const unique = new Map<string, (typeof tokens)[number]>();
    for (const token of tokens) unique.set(tokenIdentityKey(token.chain, token.address), token);
    const list = [...unique.values()];
    assert.ok(list.length >= 100, `expected >= 100 tokens, got ${list.length}`);

    let checked = 0;
    let dexMatched = 0;
    let dexUnavailable = 0;
    const failures: string[] = [];

    const byChain = new Map<string, typeof list>();
    for (const token of list) {
      const rows = byChain.get(token.chain) ?? [];
      rows.push(token);
      byChain.set(token.chain, rows);
    }

    for (const [chain, rows] of byChain) {
      for (let i = 0; i < rows.length; i += 30) {
        const batch = rows.slice(i, i + 30);
        const url = `https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${batch
          .map((token) => encodeURIComponent(token.address))
          .join(",")}`;
        const result = await getJson(url);
        const pairs = (Array.isArray(result.json) ? result.json : []) as DexPair[];
        for (const token of batch) {
          checked += 1;
          const related = pairs.filter((pair) =>
            providerPairMatchesToken({ chain: token.chain, address: token.address }, pair, "either"),
          );
          if (!related.length) {
            dexUnavailable += 1;
            continue;
          }
          dexMatched += 1;
          for (const pair of related) {
            const baseOk = addressesMatch(token.chain, pair.baseToken?.address, token.address);
            const quoteOk = addressesMatch(token.chain, pair.quoteToken?.address, token.address);
            if (!baseOk && !quoteOk) {
              failures.push(`${token.symbol} ${token.address} pair ${pair.pairAddress} identity mismatch`);
            }
          }
        }
        await sleep(250);
      }
    }

    assert.equal(failures.length, 0, failures.slice(0, 8).join("\n"));
    assert.equal(checked, list.length);
    assert.ok(dexMatched >= 50, `expected many Dex identity matches, got ${dexMatched} matched / ${dexUnavailable} unavailable`);
    console.log(
      JSON.stringify({
        tokensChecked: checked,
        dexMatched,
        dexUnavailable,
        duplicateTickers: ["SYN", "SYN"],
        newlyLaunched: fresh.length,
        chains: [...byChain.keys()],
      }),
    );
  });

  it("loads genuine GeckoTerminal candles for each chart timeframe on the requested mint pool", async () => {
    const ranges = [
      { range: "1m", timeframe: "minute", aggregate: 1 },
      { range: "5m", timeframe: "minute", aggregate: 5 },
      { range: "15m", timeframe: "minute", aggregate: 15 },
      { range: "1h", timeframe: "hour", aggregate: 1 },
      { range: "4h", timeframe: "hour", aggregate: 4 },
      { range: "1D", timeframe: "day", aggregate: 1 },
      { range: "1W", timeframe: "day", aggregate: 1 },
    ];

    for (const mint of [SYNEXUS, BONK]) {
      const pools = await getJson(
        `https://api.geckoterminal.com/api/v2/networks/solana/tokens/${encodeURIComponent(mint)}/pools?page=1`,
      );
      assert.equal(pools.status, 200);
      const rows = ((pools.json as { data?: Array<{ attributes?: { address?: string }; relationships?: { base_token?: { data?: { id?: string } } } }> }).data ?? []);
      const pool = rows.find((row) => geckoPoolMatchesMint(mint, row));
      assert.ok(pool?.attributes?.address, `no identity-matched pool for ${mint}`);
      assert.equal(geckoPoolMatchesMint(mint, pool!), true);

      for (const range of ranges) {
        const candles = await getJson(
          `https://api.geckoterminal.com/api/v2/networks/solana/pools/${encodeURIComponent(pool!.attributes!.address!)}/ohlcv/${range.timeframe}?aggregate=${range.aggregate}&limit=20&currency=usd`,
        );
        assert.equal(candles.status, 200, `${mint} ${range.range} HTTP ${candles.status}`);
        const list =
          ((candles.json as { data?: { attributes?: { ohlcv_list?: unknown[] } } }).data?.attributes?.ohlcv_list ?? []);
        const minCandles = mint === SYNEXUS && (range.range === "1W" || range.range === "1D") ? 1 : 2;
        assert.ok(list.length >= minCandles, `${mint} ${range.range} returned ${list.length} candles`);
        await sleep(1500);
      }
    }
  });
});
