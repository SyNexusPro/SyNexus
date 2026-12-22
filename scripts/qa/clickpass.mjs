// Clicks every visible control on every route, signed out.
// Usage: PLAYWRIGHT_BROWSERS_PATH=node_modules/.cache/ms-playwright node scripts/qa/clickpass.mjs desktop|mobile [routes]
import { chromium, devices } from "playwright";
import { writeFileSync, mkdirSync } from "node:fs";

const BASE = process.env.BASE || "http://127.0.0.1:5173";
const mode = process.argv[2] || "desktop";
const only = process.argv[3]?.split(",");
const ROUTES = only ?? [
  "/", "/hub", "/about", "/trust", "/contact", "/faq", "/disclaimer", "/pulse", "/security", "/security/setup",
  "/security/verify", "/god", "/hera-developer", "/owner/hera", "/owner/olympus", "/owner/integrations",
  "/owner/intelligence", "/reset-password", "/invite", "/pricing", "/academy", "/welcome", "/refund-policy", "/terms",
  "/privacy", "/account-deletion", "/data-deletion", "/wallet-terms", "/wallet", "/liquidity-treasury",
  "/marketing-command", "/analytics", "/blog", "/markets", "/news", "/automations", "/alexis", "/alexis/setup",
  "/trading-gateway", "/watchlist", "/token/bitcoin", "/get-burnt", "/trade",
];
const OUT = "docs/testing-reports/release-repair-20261222";
mkdirSync(`${OUT}/shots`, { recursive: true });
const SEL = 'button, a[href], [role="button"], [role="tab"], summary, select, input[type="checkbox"], input[type="radio"]';

const browser = await chromium.launch();
async function makeContext() {
const ctx = await browser.newContext(
  mode === "mobile" ? { ...devices["iPhone 14"], defaultBrowserType: undefined } : { viewport: { width: 1366, height: 860 } },
);
// The local app talks to the production database: refuse anything that could change it.
await ctx.route("**/*", (route) => {
  const req = route.request();
  const url = req.url();
  if (req.method() !== "GET" && req.method() !== "HEAD" && req.method() !== "OPTIONS") {
    if (/supabase\.co/.test(url) || /\/api\/(account|membership|community|contact|invite|affiliate|alexis|owner)/.test(url)) {
      return route.fulfill({ status: 401, contentType: "application/json", body: '{"ok":false,"error":"blocked by test"}' });
    }
  }
  return route.continue();
});

await ctx.addInitScript(() => { try { localStorage.setItem("synexus_boot_intro_seen", "1"); } catch { /* ignore */ } });
return ctx;
}

const results = [];
const routes = [];
const save = () => writeFileSync(`${OUT}/click-${mode}${only ? "-subset" : ""}.json`, JSON.stringify({ routes, results }, null, 1));

async function open(page, path) {
  await page.goto(BASE + path, { waitUntil: "domcontentloaded", timeout: 45000 });
  // Ready means the loading text is gone and the number of controls has stopped changing.
  let last = -1;
  for (let i = 0; i < 24; i += 1) {
    await page.waitForTimeout(500);
    const n = await page.evaluate((sel) => (/^\s*Loading/.test(document.body.innerText) ? -2 : document.querySelectorAll(sel).length), SEL).catch(() => -3);
    if (n > 0 && n === last && i >= 2) return;
    last = n;
  }
}

async function controls(page, shell) {
  return page.evaluate(
    ({ SEL, shell }) => {
      document.querySelectorAll("[data-qa]").forEach((el) => el.removeAttribute("data-qa"));
      const modal = document.querySelector('[role="dialog"][aria-modal="true"]');
      const main = document.querySelector("main");
      const seen = {};
      const out = [];
      for (const el of document.querySelectorAll(SEL)) {
        const inMain = Boolean(main && main.contains(el));
        // A modal sheet is on top: only its own controls are reachable.
        if (modal ? !modal.contains(el) : !shell && !inMain) continue;
        const box = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        if (box.width < 2 || box.height < 2 || cs.visibility === "hidden" || cs.display === "none" || !el.checkVisibility?.()) continue;
        const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("name") || "")
          .replace(/\s+/g, " ").trim().slice(0, 60);
        const key = el.getAttribute("href") ? `A|${el.getAttribute("href")}` : `${el.tagName}|${name}|`;
        seen[key] = (seen[key] || 0) + 1;
        if (seen[key] > 1) continue;
        out.push({ key, name, tag: el.tagName, href: el.getAttribute("href"), target: el.getAttribute("target"),
          disabled: el.disabled || el.getAttribute("aria-disabled") === "true" });
      }
      return out;
    },
    { SEL, shell },
  );
}

const locate = (page, key) =>
  page.evaluateHandle(
    ({ SEL, key }) =>
      [...document.querySelectorAll(SEL)].find((el) => {
        const name = (el.getAttribute("aria-label") || el.innerText || el.getAttribute("title") || el.getAttribute("name") || "")
          .replace(/\s+/g, " ").trim().slice(0, 60);
        return (el.getAttribute("href") ? `A|${el.getAttribute("href")}` : `${el.tagName}|${name}|`) === key && el.checkVisibility?.();
      }) || null,
    { SEL, key },
  );

async function runRoute(path) {
  const ctx = await makeContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 200)));
  try {
    await open(page, path);
    const info = await page.evaluate(() => ({
      final: location.pathname + location.hash,
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      textLen: document.body.innerText.trim().length,
      h1: document.querySelector("h1")?.innerText?.slice(0, 60) ?? null,
      dialog: document.querySelector('[role="dialog"]')?.getAttribute("aria-label") ?? Boolean(document.querySelector('[role="dialog"]')),
    }));
    await page.screenshot({ path: `${OUT}/shots/${mode}-${path.replace(/\W+/g, "_") || "home"}.png` });
    // Guarded routes land on the login sheet over home. Home itself is tested once, under "/".
    const redirectedHome = path !== "/" && info.final.split("#")[0] === "/" && !info.dialog;
    const list = redirectedHome ? [] : await controls(page, path === "/");
    routes.push({ path, ...info, controls: list.length, errors: [...errors] });
    let dirty = false;
    for (const c of list) {
      const rec = { path, name: c.name, tag: c.tag, href: c.href };
      if (c.disabled) { results.push({ ...rec, status: "DISABLED" }); continue; }
      if (c.href && /^(https?:|mailto:|tel:)/.test(c.href)) { results.push({ ...rec, status: "EXTERNAL" }); continue; }
      if (dirty) { await open(page, path); dirty = false; }
      let el = null;
      for (let i = 0; i < 10 && !el; i += 1) {
        el = (await locate(page, c.key)).asElement();
        if (!el) await page.waitForTimeout(500);
      }
      if (!el) { results.push({ ...rec, status: "GONE" }); continue; }
      errors.length = 0;
      let requests = 0;
      const onReq = () => { requests += 1; };
      const pressed = await el.evaluate((n) => n.getAttribute("aria-pressed") === "true" || n.getAttribute("aria-selected") === "true" || n.getAttribute("aria-current") !== null || /is-active/.test(n.className)).catch(() => false);
      const before = await page.evaluate(() => {
        window.__qa = 0;
        window.__qaObs?.disconnect();
        window.__qaObs = new MutationObserver((m) => { window.__qa += m.length; });
        return location.href;
      });
      const scrollBefore = await page.evaluate(() => window.scrollY);
      const popup = page.waitForEvent("popup", { timeout: 1200 }).catch(() => null);
      try {
        await el.scrollIntoViewIfNeeded({ timeout: 3000 }).catch(async () => { el = (await locate(page, c.key)).asElement() ?? el; });
        // Baseline: how much the page changes by itself.
        const idle = await page.evaluate(async () => {
          window.__qaObs.observe(document.body, { subtree: true, childList: true, attributes: true });
          await new Promise((r) => setTimeout(r, 250));
          const n = window.__qa; window.__qa = 0; return n;
        });
        page.on("request", onReq);
        if (c.tag === "SELECT") await el.focus(); else await el.click({ timeout: 4000 }).catch(async (e) => {
          if (!/not attached/.test(String(e))) throw e;
          el = (await locate(page, c.key)).asElement();
          if (!el) throw e;
          await el.click({ timeout: 4000 });
        });
        await page.waitForTimeout(500);
        const opened = await Promise.race([popup, page.waitForTimeout(50).then(() => null)]);
        const after = await page.evaluate(() => ({ href: location.href, m: window.__qa ?? 999, dialog: Boolean(document.querySelector('[role="dialog"]')),
          y: window.scrollY, invalid: Boolean(document.activeElement?.closest?.("form")?.querySelector(":invalid")) })).catch(() => ({ href: "navigated", m: 999 }));
        const same = new URL(before).pathname === c.href || before.replace(BASE, "") === c.href;
        const status = opened ? "POPUP" : after.href !== before ? "NAV" : after.dialog ? "DIALOG" : after.m > idle * 2 + 1 ? "CHANGED"
          : requests ? "REQUEST" : Math.abs(after.y - scrollBefore) > 5 ? "SCROLL" : c.tag === "SELECT" ? "SELECT" : same ? "SAME_PAGE" : after.invalid ? "VALIDATION" : pressed ? "ALREADY_ACTIVE" : "NO_EFFECT";
        results.push({ ...rec, status, to: after.href?.replace(BASE, ""), errors: [...errors] });
        if (opened) await opened.close().catch(() => {});
        dirty = /NAV|DIALOG|POPUP/.test(status);
      } catch (e) {
        const msg = String(e);
        const cover = msg.match(/<[^>]+>[^\n]*intercepts pointer events/)?.[0];
        results.push({ ...rec, status: cover ? "BLOCKED" : "ERROR", detail: (cover || msg).slice(0, 220) });
        dirty = true;
      }
      page.off("request", onReq);
    }
  } catch (e) {
    routes.push({ path, fail: String(e).slice(0, 200) });
  }
  await ctx.close();
  save();
  console.log(path, results.filter((r) => r.path === path).length);
}
const queue = [...ROUTES];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) await runRoute(queue.shift()); }));
await browser.close();
const tally = {};
for (const r of results) tally[r.status] = (tally[r.status] || 0) + 1;
console.log(JSON.stringify(tally));
for (const r of results.filter((x) => /NO_EFFECT|BLOCKED|ERROR|GONE/.test(x.status) || x.errors?.length))
  console.log(r.status, r.path, "|", r.tag, r.name, r.href ?? "", r.detail ?? "", r.errors?.[0] ?? "");
for (const r of routes) if (r.fail || r.overflow > 1 || r.errors?.length || r.textLen < 80) console.log("ROUTE", JSON.stringify(r));
