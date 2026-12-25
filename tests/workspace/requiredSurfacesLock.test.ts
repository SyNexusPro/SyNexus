import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (rel: string) => readFileSync(new URL(`../../${rel}`, import.meta.url), "utf8");

describe("required product surfaces must not disappear", () => {
  it("keeps iOS on the full HomeFeed, not the Android static stub", () => {
    const app = read("src/App.tsx");
    assert.match(app, /\? import\("\.\/pages\/AndroidHomeStatic"\)/);
    assert.match(app, /: import\("\.\/pages\/HomeFeed"\)/);
  });

  it("keeps canonical routes for WalletConnect, Alexis, SynScan, news, auth, and owner desks", () => {
    const app = read("src/App.tsx");
    for (const route of [
      'path="wallet"',
      "path={COMMUNITY_PATH.slice(1)}",
      'path="pricing"',
      'path="academy"',
      'path="markets"',
      'path="news"',
      'path="alexis"',
      'path="security"',
      'path="security/setup"',
      'path="security/verify"',
      'path="hera-developer"',
      'path="owner/hera"',
      'path="welcome"',
      "element={<ConnectWallet />}",
      "element={<AlexisTradingCenter />}",
      "element={<NewsIntelligence />}",
      "element={<HomeFeed />}",
    ]) {
      assert.match(app, new RegExp(route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    }
  });

  it("keeps bottom-nav Wallet and SynScan entries", () => {
    const nav = read("src/components/BottomNav.tsx");
    assert.match(nav, /CONNECT_WALLET_PATH/);
    assert.match(nav, /hash: "synscan"/);
    assert.match(nav, />\s*SynScan\s*</);
    assert.match(nav, />\s*Wallet\s*</);
  });

  it("keeps the home command desk wired to existing Hera, SynScan, Academy, Wire, Alexis, and Wallet surfaces", () => {
    const home = read("src/pages/HomeFeed.tsx");
    assert.match(home, /home-feature-grid/);
    assert.match(home, /openTitanChat/);
    assert.match(home, /to="\/academy"/);
    assert.match(home, /to="\/news"/);
    assert.match(home, /to="\/alexis"/);
    assert.match(home, /to="\/wallet"/);
    assert.match(home, /to="\/markets"/);
    assert.match(home, /CRYPT_ACADEMY_NAME/);
    assert.match(home, /hera\/hera-face\.jpg/);
    assert.match(home, /home-membership/);
    assert.match(home, /Next Level|readPricingTiers/);
    assert.doesNotMatch(home, /AndroidHomeStatic/);
  });

  it("does not stamp a decorative purple X on every interior page chrome", () => {
    const chrome = read("src/components/SynFuturisticChrome.tsx");
    const pricing = read("src/pages/Pricing.tsx");
    assert.doesNotMatch(chrome, /SYNEXUS_PURPLE_X_SRC/);
    assert.doesNotMatch(chrome, /syn-pricing__corner-x/);
    assert.doesNotMatch(pricing, /syn-pricing__corner-x/);
  });

  it("pins WalletConnect to Reown AppKit and fail-closes without the public project ID", () => {
    const wallet = read("src/pages/ConnectWallet.tsx");
    const meta = read("src/lib/reown/appkitMeta.ts");
    const env = read("src/vite-env.d.ts");
    assert.match(wallet, /isAppKitConfigured/);
    assert.match(wallet, /VITE_WALLETCONNECT_PROJECT_ID/);
    assert.match(meta, /import\.meta\.env\.VITE_WALLETCONNECT_PROJECT_ID/);
    assert.match(meta, /walletConnectProjectId\(\)\.length >= 8/);
    assert.match(env, /VITE_WALLETCONNECT_PROJECT_ID/);
  });

  it("documents production, local, and Reown Cloud allowed origins", () => {
    const origins = read("src/lib/reown/allowedOrigins.ts");
    assert.match(origins, /https:\/\/www\.synexus\.pro/);
    assert.match(origins, /https:\/\/synexus\.pro/);
    assert.match(origins, /http:\/\/localhost:5173/);
    assert.match(origins, /http:\/\/127\.0\.0\.1:5173/);
  });

  it("keeps live trading compile-time hard-off", () => {
    const lockdown = read("lib/server/alexis/liveLockdown.ts");
    const trading = read("src/config/trading.ts");
    assert.match(lockdown, /ALEXIS_LIVE_EXECUTION_HARD_OFF = true as const/);
    assert.match(lockdown, /mayExecuteRealFills: false/);
    assert.match(trading, /VITE_TRADING_ENABLED/);
    assert.match(trading, /TRADING_BUILD_ENABLED/);
  });

  it("keeps Hera Marin identity on web, companion, and Android", () => {
    const companion = read("src/hera-companion/main.tsx");
    const preference = read("src/lib/hera/heraVoicePreference.ts");
    const voices = read("src/config/heraVoices.ts");
    const android = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(companion, /__HERA_APPROVED_VOICE__ = "marin"/);
    assert.match(preference, /marin-sultry-mid-1/);
    assert.match(voices, /HERA_DEFAULT_VOICE = "marin"/);
    assert.match(android, /__HERA_APPROVED_VOICE__='marin'/);
  });

  it("keeps owner desks isolated from customer routes", () => {
    const owner = read("src/pages/OwnerHera.tsx");
    const developer = read("src/pages/HeraDeveloper.tsx");
    assert.match(owner, /isOwnerScreen/);
    assert.match(owner, /Navigate to="\/"/);
    assert.match(developer, /isOwnerScreen|Navigate/);
  });

  it("does not stall Home Pulse on Waiting for feed", () => {
    const home = read("src/pages/HomeFeed.tsx");
    assert.doesNotMatch(home, /Waiting for feed/);
    assert.match(home, /formatPulseClock\(pulseUpdatedAt, pulseLoading\)/);
  });
});
