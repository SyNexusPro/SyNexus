// Measures frames and click-to-step time while the walkthrough is open.
// Usage: PLAYWRIGHT_BROWSERS_PATH=node_modules/.cache/ms-playwright node scripts/qa/walkthrough-frames.mjs
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const BASE = process.env.BASE || "http://127.0.0.1:5173";
const PENDING = readFileSync("src/lib/heraOnboardingSequence.ts", "utf8").match(/HERA_SIGNUP_DEMO_PENDING_KEY\s*=\s*"([^"]+)"/)[1];
const browser = await chromium.launch();
for (const [label, open, css] of [
  ["closed", false, ""], ["open", true, ""],
  ["open, no blur", true, ".hera-sw{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}"],
  ["open, page behind hidden", true, "#root{visibility:hidden!important}"],
]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript(([key, on]) => {
    localStorage.setItem("synexus_boot_intro_seen", "1");
    if (on) localStorage.setItem(key, "1");
    window.__long = [];
    new PerformanceObserver((l) => { for (const e of l.getEntries()) window.__long.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: "longtask", buffered: true });
  }, [PENDING, open]);
  const page = await ctx.newPage();
  await page.goto(`${BASE}/`, { waitUntil: "domcontentloaded" });
  if (open) await page.locator(".hera-sw").waitFor({ timeout: 20000 });
  if (css) await page.addStyleTag({ content: css });
  const frames = [];
  for (let s = 0; s < 5; s += 1) frames.push(await page.evaluate(() => new Promise((done) => { let n = 0; const t0 = performance.now(); const f = () => { n += 1; performance.now() - t0 > 2000 ? done(Math.round(n / ((performance.now() - t0) / 1000))) : requestAnimationFrame(f); }; requestAnimationFrame(f); })));
  const steps = [];
  if (open) for (let i = 2; i <= 5; i += 1) steps.push(await page.evaluate((n) => new Promise((done) => {
    const t0 = performance.now();
    [...document.querySelectorAll(".hera-sw button")].find((b) => b.textContent === "Next").click();
    const poll = () => document.querySelector(".hera-sw__step-label")?.textContent.includes(`${n} of 5`) ? done(Math.round(performance.now() - t0)) : setTimeout(poll, 1);
    poll();
  }), i));
  const long = await page.evaluate(() => window.__long);
  console.log(label, "| fps per 2s:", frames.join(","), "| step ms:", steps.join(","), "| long tasks:", long.length, "worst", Math.max(0, ...long.map((l) => l[1])), "ms, last at", long.at(-1)?.[0] ?? "-", "ms");
  await ctx.close();
}
await browser.close();
