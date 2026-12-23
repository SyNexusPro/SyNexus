// Checks the controls the click pass flagged on the token and Pulse pages.
import { chromium, devices } from "playwright";
const b = await chromium.launch();
for (const mode of ["desktop", "mobile"]) {
  const ctx = await b.newContext(mode === "mobile" ? { ...devices["iPhone 14"], defaultBrowserType: undefined } : { viewport: { width: 1366, height: 860 } });
  await ctx.addInitScript(() => localStorage.setItem("synexus_boot_intro_seen", "1"));
  const p = await ctx.newPage();
  await p.goto("http://127.0.0.1:5173/token/bitcoin", { waitUntil: "domcontentloaded" });
  const s = p.getByRole("button", { name: /submit report/i }).first();
  await s.waitFor({ timeout: 20000 }); await p.waitForTimeout(6000);
  await s.scrollIntoViewIfNeeded(); await p.waitForTimeout(500);
  console.log(mode, "submit report", JSON.stringify(await s.evaluate((n) => { const r = n.getBoundingClientRect(); const t = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); const c = document.querySelector(".detail-chart")?.getBoundingClientRect(); return { button: [r.top, r.bottom], onTop: t?.tagName + "." + t?.className, reachable: n.contains(t), chart: c && [c.top, c.bottom], disabled: n.disabled }; })));
  await p.screenshot({ path: `docs/testing-reports/release-repair-20261222/shots/suspect-submit-${mode}.png` });
  const f = p.getByRole("button", { name: /full screen/i }).first();
  if (await f.count()) { await f.click(); await p.waitForTimeout(800); console.log(mode, "fullscreen element", await p.evaluate(() => document.fullscreenElement?.className ?? null)); await p.evaluate(() => document.exitFullscreen?.().catch(() => {})); }
  for (const path of ["/token/bitcoin", "/trading-gateway"]) {
    await p.goto("http://127.0.0.1:5173" + path, { waitUntil: "domcontentloaded" });
    const a = p.getByRole("button", { name: "Advanced", exact: true }).first(); await a.waitFor({ timeout: 20000 }); await p.waitForTimeout(3000);
    const st = () => a.evaluate((n) => [n.getAttribute("aria-pressed"), n.className, document.querySelector(".app-shell")?.className]);
    const x = await st(); await a.click(); await p.waitForTimeout(500); console.log(mode, path, "Advanced", JSON.stringify(x), "->", JSON.stringify(await st()));
  }
  await p.goto("http://127.0.0.1:5173/pulse", { waitUntil: "domcontentloaded" }); await p.waitForTimeout(12000);
  for (const name of ["Refresh stats", "Refresh"]) {
    const r = p.getByRole("button", { name, exact: true }).first(); if (!(await r.count())) { console.log(mode, name, "absent"); continue; }
    const reqs = []; const on = (q) => /\/api\//.test(q.url()) && reqs.push(new URL(q.url()).pathname); p.on("request", on);
    await r.click(); await p.waitForTimeout(3000); p.off("request", on); console.log(mode, name, [...new Set(reqs)].join(" ") || "no API request");
  }
  await ctx.close();
}
await b.close();
