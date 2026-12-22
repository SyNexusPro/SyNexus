// Gainers after Losers, and Google sign-in before opening Forgot password.
import { chromium } from "playwright";
const b = await chromium.launch(); const p = await b.newPage(); p.setDefaultTimeout(20000);
await p.addInitScript(() => localStorage.setItem("synexus_boot_intro_seen", "1"));
await p.goto("http://127.0.0.1:5173/markets"); const m = p.locator("main"); await m.getByText("Losers", { exact: true }).first().waitFor(); await p.waitForTimeout(4000);
const a = await m.innerText(); await m.getByText("Losers", { exact: true }).first().click(); await p.waitForTimeout(2000); const l = await m.innerText();
await m.getByText("Gainers", { exact: true }).first().click(); await p.waitForTimeout(2000); const g = await m.innerText();
console.log("Losers differs", l !== a, "| Gainers switches back", g !== l);
await p.goto("http://127.0.0.1:5173/watchlist"); const d = p.getByRole("dialog", { name: /Sign in/i }); await d.waitFor();
const google = d.getByRole("button", { name: /Google/ }).first(); await google.waitFor(); console.log("Google visible, enabled", await google.isEnabled());
const nav = p.waitForRequest((r) => /accounts\.google|auth\/v1\/authorize/.test(r.url()), { timeout: 20000 }).then((r) => new URL(r.url()).host, () => "no Google request");
await p.waitForTimeout(5000); await google.click(); console.log("Google click ->", await nav);
await p.goto("http://127.0.0.1:5173/watchlist"); await d.waitFor(); await d.getByRole("button", { name: /Forgot password/ }).click(); await p.waitForTimeout(800); console.log("After Forgot:", (await p.getByRole("dialog").first().innerText()).replace(/\s+/g, " ").slice(0, 300));
await b.close();
