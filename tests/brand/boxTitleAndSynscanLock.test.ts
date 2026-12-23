import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

/**
 * LOCKED: shared box titles use the front-page SYNSCAN display face (Oxanium),
 * and the SynScan search bar shows token examples in its placeholder (no preset chips).
 */
const readText = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("LOCKED box titles and SynScan search bar", () => {
  it("keeps the shared Oxanium box-title rule for each panel's first heading", () => {
    const css = readText("src/index.css");
    assert.match(css, /Shared box title \(matches the front-page SYNSCAN display heading\)/);
    assert.match(css, /:is\(\[class\*="panel"\], \[class\*="card"\], \[class\*="box"\], \[class\*="sheet"\]\) > :is\(h2, h3\):first-child/);
  });

  it("keeps SynScan search placeholder with token examples and no preset chip row", () => {
    const panel = readText("src/components/ShouldIBuyPanel.tsx");
    assert.match(panel, /SEARCH_PLACEHOLDER_TOKENS = \["BONK", "WIF", "JUP"\]/);
    assert.doesNotMatch(panel, /should-i-buy__examples"/);
    assert.doesNotMatch(panel, /EASY_EXAMPLES/);
  });

  it("keeps the Titan AI Trading Gateway hero heading in the Oxanium display face", () => {
    const css = readText("src/index.css");
    const block = css.match(/\.alexis-hero h1 \{[\s\S]*?\}/)?.[0] ?? "";
    assert.match(block, /font-family:\s*"Oxanium"/);
    assert.match(block, /text-transform:\s*uppercase/);
    assert.match(block, /rgba\(139,\s*0,\s*255/);
  });

  it("keeps SynScan scan wiring intact (handleAnalyze and deep link)", () => {
    const panel = readText("src/components/ShouldIBuyPanel.tsx");
    assert.match(panel, /handleAnalyze/);
    assert.match(panel, /initialScan/);
  });

  it("labels the token scanner SyN Scan, never Token analysis", () => {
    const panel = readText("src/components/ShouldIBuyPanel.tsx");
    assert.match(panel, /synscan-title__ultra">SyN/);
    assert.match(panel, /synscan-title__white">Scan/);
    assert.doesNotMatch(panel, /Token analysis/);
    assert.doesNotMatch(panel, /Scan a token/);
  });
});
