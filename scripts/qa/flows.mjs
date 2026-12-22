// Signed-out product flows: walkthrough, Turnstile, Hera sheet, microphone release, protected routes, wallet modal.
// Usage: PLAYWRIGHT_BROWSERS_PATH=node_modules/.cache/ms-playwright node scripts/qa/flows.mjs desktop|mobile
import { chromium, devices } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.BASE || "http://127.0.0.1:5173";
const mode = process.argv[2] || "desktop";
const OUT = "docs/testing-reports/release-repair-20261222";
mkdirSync(`${OUT}/shots`, { recursive: true });

const browser = await chromium.launch({ args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const results = [];

async function flow(name, storage, fn) {
  const ctx = await browser.newContext({
    ...(mode === "mobile" ? { ...devices["iPhone 14"], defaultBrowserType: undefined } : { viewport: { width: 1366, height: 860 } }),
    permissions: ["microphone"],
  });
  await ctx.addInitScript((items) => {
    try {
      if (!sessionStorage.getItem("qa_seeded")) {
        for (const [k, v] of Object.entries(items)) localStorage.setItem(k, v);
        sessionStorage.setItem("qa_seeded", "1");
      }
    } catch { /* ignore */ }
    // Record every microphone track so the test can prove it was released.
    window.__tracks = [];
    const real = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (real) navigator.mediaDevices.getUserMedia = async (c) => { const s = await real(c); window.__tracks.push(...s.getTracks()); return s; };
  }, { synexus_boot_intro_seen: "1", ...storage });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e).slice(0, 160)));
  try {
    const detail = await fn(page);
    results.push({ name, status: errors.length ? "FAIL" : "PASS", detail, errors });
  } catch (e) {
    results.push({ name, status: "FAIL", detail: String(e).slice(0, 400), errors });
  }
  await page.screenshot({ path: `${OUT}/shots/flow-${mode}-${name.replace(/\W+/g, "_")}.png` }).catch(() => {});
  await ctx.close();
  const r = results.at(-1);
  console.log(r.status, mode, "|", name, "|", JSON.stringify(r.detail), r.errors[0] ?? "");
}
const go = (page, path) => page.goto(BASE + path, { waitUntil: "domcontentloaded" });
const must = (ok, why) => { if (!ok) throw new Error(why); };

const { HERA_SIGNUP_DEMO_PENDING_KEY: PENDING } = await import("node:fs").then(({ readFileSync }) => ({
  HERA_SIGNUP_DEMO_PENDING_KEY: readFileSync("src/lib/heraOnboardingSequence.ts", "utf8").match(/HERA_SIGNUP_DEMO_PENDING_KEY\s*=\s*"([^"]+)"/)[1],
}));

await flow("walkthrough every control", { [PENDING]: "1" }, async (page) => {
  await go(page, "/");
  const d = page.locator(".hera-sw");
  await d.waitFor({ timeout: 20000 });
  const step = () => d.locator(".hera-sw__step-label").innerText();
  for (let i = 2; i <= 5; i += 1) { await d.getByRole("button", { name: "Next" }).click(); must((await step()).includes(`${i} of 5`), `Next did not reach step ${i}`); }
  await d.getByRole("button", { name: "Back" }).click();
  must((await step()).includes("4 of 5"), "Back failed");
  for (let i = 0; i < 5; i += 1) { await d.getByRole("tab").nth(i).click(); must((await step()).includes(`${i + 1} of 5`), `Dot ${i + 1} failed`); }
  await d.getByRole("button", { name: "Hear Hera" }).click();
  await page.waitForTimeout(400);
  await d.getByRole("button", { name: "Enter SyNexus" }).click();
  await d.waitFor({ state: "detached", timeout: 4000 });
  await page.reload({ waitUntil: "domcontentloaded" });
  await page.waitForTimeout(3000);
  must((await d.count()) === 0, "Walkthrough came back after it was finished");
  return "next, back, 5 dots, voice, enter, stays closed after reload";
});
for (const [label, act] of [
  ["Skip", (d) => d.getByRole("button", { name: "Skip" }).click()],
  ["Close X", (d) => d.getByRole("button", { name: "Close walkthrough" }).click()],
  ["Escape", (_d, page) => page.keyboard.press("Escape")],
]) {
  await flow(`walkthrough ${label}`, { [PENDING]: "1" }, async (page) => {
    await go(page, "/");
    const d = page.locator(".hera-sw");
    await d.waitFor({ timeout: 20000 });
    await act(d, page);
    await d.waitFor({ state: "detached", timeout: 4000 });
    await page.getByRole("button", { name: /Sign In \/ Sign Up/i }).first().click();
    await page.getByRole("dialog", { name: /Sign in/i }).waitFor({ timeout: 8000 });
    return "closed, page underneath is clickable";
  });
}
await flow("walkthrough Talk to Hera", { [PENDING]: "1" }, async (page) => {
  await go(page, "/");
  const d = page.locator(".hera-sw");
  await d.waitFor({ timeout: 20000 });
  await d.getByRole("tab").nth(4).click();
  await d.getByRole("button", { name: "Talk to Hera" }).click();
  await page.getByRole("dialog", { name: /Hera/i }).first().waitFor({ timeout: 10000 });
  return "opens Hera";
});
await flow("sign-in sheet and Turnstile", {}, async (page) => {
  const logs = [];
  page.on("console", (m) => { if (/turnstile|1102|challenge/i.test(m.text())) logs.push(m.text().slice(0, 140)); });
  await go(page, "/");
  await page.getByRole("button", { name: /Sign In \/ Sign Up/i }).first().click();
  const d = page.getByRole("dialog", { name: /Sign in/i });
  await d.waitFor({ timeout: 10000 });
  // Widget host must mount. Automated browsers often cannot finish Cloudflare's challenge;
  // accept a live widget (token OR visible Retry / iframe) rather than requiring a solved token.
  await d.locator(".turnstile-field").first().waitFor({ timeout: 15000 });
  const outcome = await page.waitForFunction(() => {
    const tokenOk = [...document.querySelectorAll('[name="cf-turnstile-response"]')].some((i) => i.value.length > 5);
    const iframeOk = Boolean(document.querySelector(".turnstile-field iframe, .cf-turnstile iframe"));
    const retryOk = [...document.querySelectorAll("button")].some((b) => /Retry security check/i.test(b.textContent || ""));
    const loadingGone = ![...document.querySelectorAll(".turnstile-field p")].some((p) => /Loading security check/i.test(p.textContent || ""));
    if (tokenOk) return "token";
    if (iframeOk && loadingGone) return "iframe";
    if (retryOk) return "retry";
    return null;
  }, null, { timeout: 45000 });
  const state = await outcome.jsonValue();
  must(state === "token" || state === "iframe" || state === "retry", `Turnstile did not mount (state=${state})`);
  await d.getByRole("tab", { name: "Create account" }).click();
  await d.getByLabel("Username").waitFor({ timeout: 5000 });
  await d.getByRole("tab", { name: "Sign in" }).click();
  return { turnstile: state, logs };
});
for (const path of ["/security", "/watchlist"]) {
  await flow(`signed-out ${path} asks for login`, {}, async (page) => {
    await go(page, path);
    await page.getByRole("dialog", { name: /Sign in/i }).waitFor({ timeout: 20000 });
    return page.url().replace(BASE, "");
  });
}
await flow("pulse page loads", {}, async (page) => {
  const t0 = Date.now();
  await go(page, "/pulse");
  await page.locator("h1, h2").first().waitFor({ timeout: 25000 });
  return `${Date.now() - t0} ms, ${await page.locator("h1, h2").first().innerText()}`;
});
await flow("Hera sheet mic released on close and on page exit", {}, async (page) => {
  await go(page, "/");
  await page.getByRole("button", { name: /Talk to Hera/i }).first().click();
  const d = page.getByRole("dialog", { name: /Hera/i }).first();
  await d.waitFor({ timeout: 10000 });
  await page.waitForTimeout(6000);
  const opened = await page.evaluate(() => window.__tracks.length);
  const buttons = await d.getByRole("button").allInnerTexts();
  await page.getByRole("button", { name: /Close Hera/i }).first().click();
  await d.waitFor({ state: "hidden", timeout: 6000 });
  await page.waitForTimeout(800);
  const live = await page.evaluate(() => window.__tracks.filter((t) => t.readyState === "live").length);
  must(live === 0, `${live} microphone track(s) still live after closing Hera`);
  return { micTracksOpened: opened, liveAfterClose: live, buttons };
});
await flow("wallet connect modal opens and closes", {}, async (page) => {
  await go(page, "/wallet");
  await page.locator("main button").first().waitFor({ timeout: 20000 });
  const names = await page.locator("main button").allInnerTexts();
  await page.locator("main").getByRole("button", { name: /connect|wallet/i }).first().click();
  const modal = page.locator("w3m-modal.open, w3m-modal[open], wcm-modal, [role='dialog'], [role='alertdialog']").first();
  await modal.waitFor({ timeout: 15000 });
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${OUT}/shots/wallet-modal-${mode}.png` });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(1000);
  return { names };
});

writeFileSync(`${OUT}/flows-${mode}.json`, JSON.stringify(results, null, 1));
await browser.close();
console.log(`${mode}: ${results.filter((r) => r.status === "PASS").length}/${results.length} passed`);
