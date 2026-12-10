import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import {
  MEMBERSHIP_CANON,
  NEXT_LEVEL_PRICE_USD_MONTHLY,
  PANTHEON_PRICE_USD_MONTHLY,
  PRODUCT_NAMES,
  platformCanonPromptBlock,
  platformCanonPromptMustMatchClient,
  platformCanonSnapshot,
} from "./platformCanon.js";
import { HARD_MAX_EXPOSURE_PCT } from "../alexis/riskEngine.js";
import { PLATFORM_CANON_PROMPT_BLOCK } from "../../../src/lib/titan/platformCanonText.js";

describe("platformCanon", () => {
  it("matches proPricing.ts USD constants", () => {
    const src = readFileSync(resolve(process.cwd(), "src/config/proPricing.ts"), "utf8");
    assert.match(src, new RegExp(`SYNEXUS_NEXT_LEVEL_PRICE_USD\\s*=\\s*${NEXT_LEVEL_PRICE_USD_MONTHLY}`));
    assert.match(src, new RegExp(`SYNEXUS_PANTHEON_PRICE_USD\\s*=\\s*${PANTHEON_PRICE_USD_MONTHLY}`));
  });

  it("encodes membership and custody facts correctly", () => {
    assert.equal(MEMBERSHIP_CANON.nextLevelIncludesPantheon, false);
    assert.equal(MEMBERSHIP_CANON.nextLevelIncludesSocial, false);
    assert.equal(MEMBERSHIP_CANON.nextLevelIncludesAlexis, false);
    assert.equal(MEMBERSHIP_CANON.pantheonIncludesSocial, true);
    assert.equal(MEMBERSHIP_CANON.pantheonIncludesAlexis, true);
    assert.equal(MEMBERSHIP_CANON.alexisExtraBotFee, false);
    assert.equal(PRODUCT_NAMES.securityScreen, "SyNScan");
    const snap = platformCanonSnapshot();
    assert.equal(snap.trading.hardMaxCapitalAllocationPct, HARD_MAX_EXPOSURE_PCT);
    assert.equal(snap.trading.custodialCustomerFunds, false);
    assert.match(platformCanonPromptBlock(), /does NOT include Pantheon/);
    assert.match(platformCanonPromptBlock(), /SyNScan/);
    assert.equal(platformCanonPromptMustMatchClient(PLATFORM_CANON_PROMPT_BLOCK), true);
  });
});
