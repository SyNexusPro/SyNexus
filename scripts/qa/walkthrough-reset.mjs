// Moves to step 3 as early as possible and reports whether anything sends the walkthrough back to step 1.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const PENDING = readFileSync("src/lib/heraOnboardingSequence.ts", "utf8").match(/HERA_SIGNUP_DEMO_PENDING_KEY\s*=\s*"([^"]+)"/)[1];
const browser = await chromium.launch();
let resets = 0;
for (let run = 0; run < 4; run += 1) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript((key) => {
    if (!sessionStorage.getItem("s")) { localStorage.setItem("synexus_boot_intro_seen", "1"); localStorage.setItem(key, "1"); sessionStorage.setItem("s", "1"); }
    window.__log = [];
    const real = window.dispatchEvent.bind(window);
    window.dispatchEvent = (e) => { if (/walkthrough|signup/i.test(e.type)) window.__log.push(`${Math.round(performance.now())}ms event ${e.type}`); return real(e); };
    let last = "";
    setInterval(() => { const now = document.querySelector(".hera-sw__step-label")?.textContent ?? "none"; if (now !== last) { window.__log.push(`${Math.round(performance.now())}ms ${now}`); last = now; } }, 5);
  }, PENDING);
  const page = await ctx.newPage();
  page.on("framenavigated", (f) => { if (f === page.mainFrame()) console.log("  navigation", f.url()); });
  await page.goto("http://127.0.0.1:5173/", { waitUntil: "domcontentloaded" });
  await page.locator(".hera-sw").waitFor({ timeout: 20000 });
  await page.evaluate(() => document.querySelectorAll(".hera-sw [role=tab]")[2].click());
  await page.waitForTimeout(6000);
  const log = await page.evaluate(() => window.__log);
  const bad = !log.at(-1).includes("3 of 5");
  resets += bad;
  console.log(bad ? "RESET" : "OK", log.join(" -> "));
  await ctx.close();
}
await browser.close();
process.exit(resets ? 1 : 0);
