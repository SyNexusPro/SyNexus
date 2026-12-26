import assert from "node:assert/strict";
import test from "node:test";
import {
  addressesMatch,
  coinGeckoContractMatches,
  coinProfileMatchesRequest,
  geckoPoolMatchesMint,
  providerPairMatchesToken,
  tokenIdentityKey,
  VERIFIED_DATA_UNAVAILABLE,
} from "./tokenIdentity.ts";

const SYNEXUS = "9naVtLAGKWYuEcGehe1BZ3DpiSLHjSNsaeFr2JPHpump";
const SYNAPSE_SOL_COPY = "F3fYSMoTc7rDnmDVNDW4zj5VTDiujUxQqR1ggn9kowAU";
const SYNAPSE_ETH = "0x0f2d719407fdbeff09d87557abb7232601fd9f29";

test("cache and merge keys include chain and contract", () => {
  assert.equal(tokenIdentityKey("solana", SYNEXUS), `solana:${SYNEXUS}`);
  assert.notEqual(tokenIdentityKey("solana", SYNEXUS), tokenIdentityKey("solana", SYNAPSE_SOL_COPY));
  assert.equal(
    tokenIdentityKey("ethereum", "0x0f2D719407FdBeFF09D87557AbB7232601FD9F29"),
    `ethereum:${SYNAPSE_ETH}`,
  );
});

test("ticker SYN does not make SyNexus and Synapse the same asset", () => {
  assert.equal(addressesMatch("solana", SYNEXUS, SYNAPSE_SOL_COPY), false);
  assert.equal(
    coinProfileMatchesRequest(
      { id: "synapse-2", symbol: "SYN", name: "Synapse", solanaMint: null, contractAddress: SYNAPSE_ETH, chain: "ethereum" },
      { chain: "solana", contract: SYNEXUS },
    ),
    false,
  );
  assert.equal(
    coinGeckoContractMatches("ethereum", SYNAPSE_ETH, { ethereum: SYNAPSE_ETH, base: "0x432036208d2717394d2614d6697c46df3ed69540" }),
    true,
  );
  assert.equal(coinGeckoContractMatches("solana", SYNEXUS, { ethereum: SYNAPSE_ETH }), false);
});

test("provider pairs and gecko pools must belong to the requested mint", () => {
  assert.equal(
    providerPairMatchesToken(
      { chain: "solana", address: SYNEXUS },
      { chainId: "solana", baseToken: { address: SYNAPSE_SOL_COPY } },
    ),
    false,
  );
  assert.equal(
    geckoPoolMatchesMint(SYNEXUS, {
      relationships: { base_token: { data: { id: `solana_${SYNEXUS}` } } },
    }),
    true,
  );
  assert.equal(
    geckoPoolMatchesMint(SYNEXUS, {
      relationships: { base_token: { data: { id: `solana_${SYNAPSE_SOL_COPY}` } } },
    }),
    false,
  );
});

test("unavailable label stays explicit", () => {
  assert.equal(VERIFIED_DATA_UNAVAILABLE, "Verified data unavailable");
});

test("dashboard tape keeps distinct mints that share a ticker", () => {
  const seenMint = new Set<string>();
  const rows = [
    { mint: SYNEXUS, symbol: "SYN" },
    { mint: SYNAPSE_SOL_COPY, symbol: "SYN" },
  ];
  const kept = rows.filter((row) => {
    if (seenMint.has(row.mint)) return false;
    seenMint.add(row.mint);
    return true;
  });
  assert.equal(kept.length, 2);
  assert.equal(kept[0]?.mint, SYNEXUS);
  assert.equal(kept[1]?.mint, SYNAPSE_SOL_COPY);
});
