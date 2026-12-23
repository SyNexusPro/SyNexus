// Tests, each on a fresh page, the controls the click pass could not find again.
import { chromium, devices } from "playwright";
const b = await chromium.launch(); let bad = 0;
for (const mode of ["desktop", "mobile"]) {
  const t = async (name, path, fn) => {
    const ctx = await b.newContext(mode === "mobile" ? { ...devices["iPhone 14"], defaultBrowserType: undefined } : { viewport: { width: 1366, height: 860 } });
    await ctx.addInitScript(() => localStorage.setItem("synexus_boot_intro_seen", "1"));
    const p = await ctx.newPage(); p.setDefaultTimeout(20000);
    try { await p.goto("http://127.0.0.1:5173" + path, { waitUntil: "domcontentloaded" }); const r = await fn(p); if (r === false) throw new Error("no effect"); console.log("PASS", mode, path, name, r ?? ""); }
    catch (e) { bad += 1; console.log("FAIL", mode, path, name, String(e).slice(0, 260).replace(/\n/g, " ")); }
    await ctx.close();
  };
  const btn = (p, name) => p.getByRole("button", { name, exact: true }).first();
  await t("Dismiss", "/about", async (p) => { await btn(p, "Dismiss").click(); await btn(p, "Dismiss").waitFor({ state: "detached" }); });
  for (const n of ["Gainers", "Losers"]) await t(n, "/markets", async (p) => {
    const x = p.locator("main").getByText(n, { exact: true }).first(); await x.waitFor(); await p.waitForTimeout(4000);
    const before = await p.locator("main").innerText(); await x.click(); await p.waitForTimeout(2500); return (await p.locator("main").innerText()) !== before && "list changed"; });
  await t("View details", "/markets", async (p) => { const x = p.locator("main").getByText(/^view details$/i).first(); await x.waitFor(); await p.waitForTimeout(3000); await x.click(); await p.waitForURL((u) => u.pathname !== "/markets"); return p.url(); });
  await t("Open token scanner", "/markets", async (p) => { await p.locator("main").getByText(/Open token scanner/).first().click(); await p.waitForURL((u) => u.pathname !== "/markets"); return p.url(); });
  for (const n of ["Scan now", "Refresh"]) await t(n, "/pulse", async (p) => {
    const x = btn(p, n); await x.waitFor(); await p.waitForTimeout(9000); const q = []; p.on("request", (r) => /api|rpc/.test(r.url()) && q.push(r.url().slice(0, 70)));
    const host = await x.evaluate((e) => e.closest("section,[class]")?.parentElement?.className); const before = await p.locator("main").innerText();
    await x.click(); await p.waitForTimeout(4000); const changed = (await p.locator("main").innerText()) !== before; return (q.length || changed) ? `requests=${q.length} changed=${changed} in ${host}` : (() => { throw new Error(`no request or change; in ${host}`); })(); });
  await t("Full screen", "/token/bitcoin", async (p) => { await btn(p, "Full screen").click(); await btn(p, "Close").click(); await btn(p, "Full screen").waitFor(); });
  await t("login sheet controls", "/watchlist", async (p) => { const d = p.getByRole("dialog", { name: /Sign in/i }); await d.waitFor(); await d.getByRole("button", { name: "Show password" }).click(); await d.getByRole("tab", { name: "Create account" }).click(); await d.getByRole("tab", { name: "Sign in" }).click(); await d.getByRole("button", { name: /Forgot password/ }).click(); await d.getByRole("button", { name: /Google/ }).first().waitFor(); });
}
await b.close(); process.exit(bad ? 1 : 0);
