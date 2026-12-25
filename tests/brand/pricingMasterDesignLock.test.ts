import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * LOCKED MASTER DESIGN — /pricing is the approved SyNexus page style.
 * Every other screen must match it. Do not weaken these guards without owner approval.
 */
const readText = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("LOCKED master design: /pricing", () => {
  it("keeps the master wordmark on Pricing without decorative purple-X chrome", () => {
    const pricing = readText("src/pages/Pricing.tsx");
    assert.match(pricing, /SYNEXUS_WORDMARK_SRC/);
    // Approved home/desk cleanup removed decorative purple-X stamps from Pricing chrome.
    assert.doesNotMatch(pricing, /SYNEXUS_PURPLE_X_SRC/);
    assert.doesNotMatch(pricing, /syn-pricing__corner-x/);
  });

  it("keeps the Oxanium display face and ultraviolet chamfered frames in pricing.css", () => {
    const css = readText("src/pages/pricing.css");
    assert.match(css, /font-family:\s*"Oxanium"/);
    assert.match(css, /clip-path:\s*polygon\(/);
    assert.match(css, /#8B00FF/);
  });

  it("keeps the pricing surfaces on black / ultraviolet / silver only (no lime or cyan)", () => {
    const css = readText("src/pages/pricing.css");
    const hexes = [...css.matchAll(/#([0-9a-fA-F]{6})\b/g)].map((m) => m[1]!);
    const rgbs = [...css.matchAll(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
      Number(m[3]),
    ]);
    const triples: number[][] = [
      ...hexes.map((h) => [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]),
      ...rgbs,
    ] as number[][];
    const offBrand = triples.filter(([r, g, b]) => {
      const lime = g > r + 40 && g > b + 40; // lime / green
      const cyan = g > r + 60 && b > r + 60 && Math.abs(g - b) < 60; // cyan / teal
      return lime || cyan;
    });
    assert.deepEqual(offBrand, [], `Off-brand lime/cyan colors in pricing.css: ${JSON.stringify(offBrand)}`);
  });

  it("keeps the two locked tiers and the approved trial-card copy", () => {
    const pricing = readText("src/pages/Pricing.tsx");
    assert.match(pricing, /CHOOSE YOUR ACCESS/);
    assert.match(pricing, /PICK THE TIER THAT FITS YOU/);
  });

  it("keeps the brand lock: no SVG/CSS logo substitutes and no second wordmark", () => {
    const pricing = readText("src/pages/Pricing.tsx");
    assert.doesNotMatch(pricing, /GlowingXSvg/);
    assert.doesNotMatch(pricing, /syn-pricing__wordmark-metal/);
  });
});
