import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import {
  SYNEXUS_BRAND_MARK_SRC,
  SYNEXUS_PURPLE_X_SRC,
  SYNEXUS_SYMBOL_SRC,
  SYNEXUS_WORDMARK_SRC,
  TITAN_AI_BRAND_NAME,
  TITAN_AI_BRAND_SLOGAN,
} from "../../src/config/brand.js";
import { readPricingTiers } from "../../src/config/pricingTiers.js";

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const readText = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");
const publicFile = (webPath: string) => new URL(`../../public${webPath}`, import.meta.url);

describe("SyNexus master branding assets & pricing regression guards", () => {
  it("centralizes master PNG branding assets and verifies every file exists as a valid PNG", () => {
    for (const asset of [
      SYNEXUS_BRAND_MARK_SRC,
      SYNEXUS_WORDMARK_SRC,
      SYNEXUS_PURPLE_X_SRC,
      SYNEXUS_SYMBOL_SRC,
    ]) {
      const fileUrl = publicFile(asset);
      assert.equal(existsSync(fileUrl), true, `Missing master brand asset: public${asset}`);
      const buf = readFileSync(fileUrl);
      assert.ok(buf.length > 1000, `Master brand asset looks empty: public${asset}`);
      assert.equal(buf.subarray(0, 8).equals(PNG_SIG), true, `Invalid PNG header: public${asset}`);
    }
    assert.equal(TITAN_AI_BRAND_NAME, "Titan AI");
    assert.equal(TITAN_AI_BRAND_SLOGAN, "INTELLIGENCE BEYOND LIMITS");
  });

  it("keeps the left sidebar emblem unchanged", () => {
    const nav = readText("src/components/SynCommandNav.tsx");
    assert.match(nav, /src="\/synexus-brand-mark\.png"/);
  });

  it("uses original master wordmark on Pricing with no SVG/CSS logo substitution or decorative purple-X chrome", () => {
    const pricing = readText("src/pages/Pricing.tsx");
    assert.match(pricing, /SYNEXUS_WORDMARK_SRC/);
    assert.match(pricing, /CHOOSE YOUR ACCESS/);
    assert.match(pricing, /TITAN_AI_BRAND_NAME/);
    assert.match(pricing, /TITAN_AI_BRAND_SLOGAN/);
    assert.doesNotMatch(pricing, /GlowingXSvg/);
    assert.doesNotMatch(pricing, /syn-pricing__wordmark-metal/);
    // Purple X PNG remains a shipped brand asset; Pricing no longer stamps it as chrome.
    assert.doesNotMatch(pricing, /SYNEXUS_PURPLE_X_SRC/);
    assert.doesNotMatch(pricing, /syn-pricing__corner-x/);
  });

  it("maintains only two published subscriptions (Next Level $10 with Priority benefits, Pantheon $20) with no Contact Support offer", () => {
    const tiers = readPricingTiers();
    assert.equal(tiers.length, 2);
    assert.equal(tiers[0]?.name, "Next Level");
    assert.equal(tiers[0]?.priceUsd.month, 10);
    assert.ok((tiers[0]?.priorityFeatures?.length ?? 0) >= 3);
    assert.equal(tiers[1]?.name, "Pantheon");
    assert.equal(tiers[1]?.priceUsd.month, 20);
    const pricingConfig = readText("src/config/pricingTiers.ts");
    assert.doesNotMatch(pricingConfig, /Contact support/i);
  });
});
