// Finds where an uncaught promise rejection comes from. Usage: node scripts/qa/page-error-source.mjs <url>
import { chromium } from "playwright";
const url = process.argv[2];
const b = await chromium.launch();
const p = await b.newPage();
const failed = [], bad = [];
p.on("requestfailed", (r) => failed.push(`${r.url().slice(0, 140)} ${r.failure()?.errorText}`));
p.on("response", (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url().slice(0, 140)}`); });
p.on("console", (m) => { if (m.type() === "error") console.log("console:", m.text().slice(0, 250), m.location().url?.slice(0, 120)); });
await p.addInitScript(() => {
  const P = window.Promise, orig = P.reject;
  P.reject = function (x) { if (x === undefined) console.error("REJECT_UNDEFINED " + new Error().stack); return orig.call(this, x); };
  addEventListener("unhandledrejection", (e) => console.error("UNHANDLED " + String(e.reason) + " " + (e.reason?.stack ?? "")));
});
const cdp = await p.context().newCDPSession(p);
await cdp.send("Runtime.enable");
cdp.on("Runtime.exceptionThrown", ({ exceptionDetails: d }) => console.log("EXCEPTION", d.text, d.url, d.lineNumber, d.columnNumber, JSON.stringify(d.stackTrace?.callFrames?.slice(0, 6) ?? null)));
await p.goto(url, { waitUntil: "load" });
await p.waitForTimeout(9000);
console.log("failed", failed, "bad", bad);
await b.close();
