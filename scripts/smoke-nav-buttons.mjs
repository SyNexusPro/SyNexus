/**
 * Smoke test: bottom nav Login + home Talk to Hera behave correctly on phone viewport.
 * Run: node scripts/smoke-nav-buttons.mjs
 */
import { chromium } from "../marketing-ai/node_modules/playwright/index.mjs";

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:5175";

async function skipBoot(page) {
  await page.addInitScript(() => {
    try {
      localStorage.setItem("synexus_boot_intro_seen", "1");
    } catch {
      /* ignore */
    }
  });
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];

  page.on("pageerror", (err) => errors.push(String(err)));

  await skipBoot(page);
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.getByRole("navigation", { name: "Primary" }).waitFor({ timeout: 15000 });

  const nav = page.getByRole("navigation", { name: "Primary" });
  const loginBtn = nav.getByRole("button", { name: /Login|Account|Verify/ });

  // Talk to Hera opens face-only screen
  await page.getByRole("button", { name: /Talk to Hera/i }).click();
  await page.getByRole("dialog", { name: /Talk to|Hera/i }).waitFor({ timeout: 8000 });
  await page.locator("#hera-avatar-slot").waitFor({ timeout: 5000 });
  if (await page.getByPlaceholder(/Type to Hera/i).count()) {
    throw new Error("Hera face mode still shows the type box");
  }
  await page.getByRole("button", { name: /Close Hera/i }).click();
  await page.getByRole("dialog", { name: /Talk to|Hera/i }).waitFor({ state: "hidden", timeout: 5000 });

  // Login opens login sheet
  await loginBtn.click();
  await page.getByRole("dialog", { name: /Sign in/i }).waitFor({ timeout: 10000 });
  await page.getByRole("tab", { name: "Sign in" }).waitFor();
  await page.getByRole("tab", { name: "Create account" }).click();
  await page.getByLabel("Username").waitFor();

  // Login toggles closed
  await loginBtn.click();
  await page.getByRole("dialog", { name: /Sign in/i }).waitFor({ state: "hidden", timeout: 5000 });

  // Primary destinations from home rail
  for (const { name, url } of [
    { name: /CrYpt Academy/i, url: /\/academy/ },
    { name: /SyN Wallet|Wallet/i, url: /\/wallet/ },
    { name: /Get Burnt/i, url: /\/get-burnt/ },
  ]) {
    await page.goto(BASE, { waitUntil: "domcontentloaded" });
    await page.getByRole("navigation", { name: /SyNexus destinations/i }).getByRole("link", { name }).click();
    await page.waitForURL(url, { timeout: 8000 });
  }

  // Bottom SyNScan hash
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await nav.getByRole("link", { name: /SyNScan/i }).click();
  await page.waitForURL(/\/(?:\?|#).*synscan|\/#synscan|#synscan/, { timeout: 8000 });

  if (errors.length) {
    throw new Error(`Page errors: ${errors.join("; ")}`);
  }

  console.log("OK — Login, Hera face mode, and primary destinations behave correctly.");
  await browser.close();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
