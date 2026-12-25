import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("WalletConnect surfaces must not be clipped by futuristic chrome", () => {
  it("keeps wallet stack and receive box on clip-path none", () => {
    const css = read("src/styles/synFuturistic.css");
    assert.match(css, /\.syn-wallet__stack[\s\S]*?clip-path:\s*none/);
    assert.match(css, /\.syn-wallet__receive-box[\s\S]*?clip-path:\s*none/);
    assert.match(css, /\[class\*="wallet"\]/);
    assert.match(css, /\[class\*="w3m"\]/);
    assert.match(css, /\[class\*="appkit"\]/);
    assert.match(css, /:not\(\.home-feature-card\)/);
  });

  it("keeps the official home logo lock untouched", () => {
    const home = read("src/pages/HomeFeed.tsx");
    assert.match(
      home,
      /<img className="syn-hero__logo" src="\/synexus-brand-mark\.png" alt="SyNexus" draggable=\{false\} \/>/,
    );
  });
});
