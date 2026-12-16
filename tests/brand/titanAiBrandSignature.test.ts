import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { join } from "node:path";

const root = process.cwd();

function read(rel: string) {
  return readFileSync(join(root, rel), "utf8");
}

describe("Titan AI official brand signature", () => {
  it("defines the reusable SVG component with gradient, divider, and slogan", () => {
    const src = read("src/components/TitanAiBrandSignature.tsx");
    assert.match(src, /TITAN AI/);
    assert.match(src, /INTELLIGENCE BEYOND LIMITS/);
    assert.match(src, /linearGradient/);
    assert.match(src, /#8B00FF/);
    assert.match(src, /#C4A0FF|#4B0082/);
    assert.match(src, /titan-ai-brand__divider/);
    assert.match(src, /data-testid="titan-ai-brand-signature"/);
  });

  it("ships responsive CSS on a black surface", () => {
    const css = read("src/index.css");
    assert.match(css, /\.titan-ai-brand\s*\{[\s\S]*background:\s*#000000/);
    assert.match(css, /\.titan-ai-brand--hero/);
    assert.match(css, /\.titan-ai-brand--auth/);
    assert.match(css, /\.titan-ai-brand--footer/);
    assert.match(css, /@media \(max-width: 640px\)/);
  });

  it("is placed on welcome, login/register, footer, and about surfaces", () => {
    assert.match(read("src/pages/HomeFeed.tsx"), /TitanAiBrandSignature/);
    assert.match(read("src/pages/HomeFeed.tsx"), /synexus-brand-mark\.png/);
    assert.match(read("src/pages/Welcome.tsx"), /TitanAiBrandSignature/);
    assert.match(read("src/components/QuickOperatorLogin.tsx"), /TitanAiBrandSignature/);
    assert.match(read("src/components/AppShell.tsx"), /app-footer__brand/);
    assert.match(read("src/pages/About.tsx"), /TitanAiBrandSignature/);
    assert.match(read("src/pages/AndroidHomeStatic.tsx"), /TitanAiBrandSignature/);
  });

  it("keeps locked brand colors in brand config", () => {
    const brand = read("src/config/brand.ts");
    assert.match(brand, /TITAN_AI_BRAND_NAME = "Titan AI"/);
    assert.match(brand, /INTELLIGENCE BEYOND LIMITS/);
    const css = read("src/index.css");
    assert.match(css, /#8B00FF|#8b00ff/);
    assert.match(css, /#000000/);
    assert.match(css, /#FFFFFF|#ffffff/);
  });
});
