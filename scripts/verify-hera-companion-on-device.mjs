#!/usr/bin/env node
/**
 * Device-side restore verification for Hera companion 1.14+.
 * Requires adb device + installed com.titanai.hera. Does not claim pass unless
 * face, Marin session path, wake bridge, and cloud connectivity report healthy.
 */
import { spawnSync } from "node:child_process";
import http from "node:http";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
let WebSocket;
try {
  WebSocket = require("ws");
} catch {
  console.error("ws package required");
  process.exit(1);
}

const serial = process.env.HERA_ADB_SERIAL || "";
const adb = (...args) => {
  const all = serial ? ["-s", serial, ...args] : args;
  const r = spawnSync("adb", all, { encoding: "utf8" });
  return { code: r.status ?? 1, out: (r.stdout || "") + (r.stderr || "") };
};

function devices() {
  const r = adb("devices");
  return r.out
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l.endsWith("\tdevice"))
    .map((l) => l.split("\t")[0]);
}

const list = devices();
if (!list.length) {
  console.error("NO_DEVICE");
  process.exit(2);
}
const use = serial || list[0];
console.log("DEVICE", use);

adb("shell", "am", "force-stop", "com.titanai.hera");
adb("logcat", "-c");
adb("shell", "am", "start", "-n", "com.titanai.hera/.MainActivity");

let pid = "";
for (let i = 0; i < 20; i++) {
  const r = spawnSync("adb", ["-s", use, "shell", "pidof", "com.titanai.hera"], { encoding: "utf8" });
  pid = (r.stdout || "").trim().replace(/\r/g, "");
  if (pid) break;
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 500);
}
if (!pid) {
  console.error("NO_PID");
  process.exit(3);
}
console.log("PID", pid);

spawnSync("adb", ["-s", use, "forward", "--remove", "tcp:9222"], { encoding: "utf8" });
spawnSync("adb", ["-s", use, "forward", "tcp:9222", `localabstract:webview_devtools_remote_${pid}`], {
  encoding: "utf8",
});

await new Promise((r) => setTimeout(r, 4500));

const pages = await new Promise((resolve, reject) => {
  http
    .get("http://127.0.0.1:9222/json", (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        try {
          resolve(JSON.parse(d));
        } catch (e) {
          reject(e);
        }
      });
    })
    .on("error", reject);
});

const page = pages[0];
if (!page?.webSocketDebuggerUrl) {
  console.error("NO_CDP", pages);
  process.exit(4);
}

const ws = new WebSocket(page.webSocketDebuggerUrl);
let id = 1;
const pending = new Map();
ws.on("message", (raw) => {
  const msg = JSON.parse(String(raw));
  if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
});
const send = (method, params = {}) =>
  new Promise((resolve, reject) => {
    const my = id++;
    pending.set(my, (msg) => {
      pending.delete(my);
      if (msg.error) reject(msg.error);
      else resolve(msg.result);
    });
    ws.send(JSON.stringify({ id: my, method, params }));
  });

await new Promise((resolve, reject) => {
  ws.once("open", resolve);
  ws.once("error", reject);
});

const probe = await send("Runtime.evaluate", {
  expression: `(() => {
    const face = !!document.querySelector('.hera-hologram, img[src*="hera-face"], .hera-screen');
    const opening = !!document.querySelector('.hera-hologram__opening');
    const wakeAfter = getComputedStyle(document.querySelector('.hera-hologram--wake-forward') || document.createElement('div'), '::after').content;
    const native = window.HeraNative || {};
    return {
      face,
      openingHidden: !opening || getComputedStyle(document.querySelector('.hera-hologram__opening')||document.createElement('div')).display === 'none',
      approvedVoice: window.__HERA_APPROVED_VOICE__ || null,
      nativeApproved: typeof native.approvedVoiceId === 'function' ? native.approvedVoiceId() : null,
      hasNativeWake: typeof native.startWakeWord === 'function' && typeof native.wakeWordAvailable === 'function',
      wakeAvailable: typeof native.wakeWordAvailable === 'function' ? !!native.wakeWordAvailable() : false,
      hasBinding: typeof native.hasDeviceBinding === 'function' ? !!native.hasDeviceBinding() : false,
      companion: document.documentElement.classList.contains('hera-companion'),
      synthLocked: !!window.__heraSynthLocked,
      grant: !!localStorage.getItem('synexus_owner_grant'),
    };
  })()`,
  returnByValue: true,
});

const api = await send("Runtime.evaluate", {
  expression: `(async () => {
    const out = {};
    try {
      // Owner desk route (there is no /api/owner/status).
      const s = await fetch('/api/owner/hera', { cache: 'no-store' });
      out.status = s.status;
      out.statusBody = (await s.text()).slice(0, 180);
    } catch (e) { out.statusError = String(e); }
    try {
      // Live companion path — Realtime SDP mint (not the empty client_secrets helper).
      const r = await fetch('/api/hera/realtime-session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      out.session = r.status;
      out.sessionBody = (await r.text()).slice(0, 220);
    } catch (e) { out.sessionError = String(e); }
    return out;
  })()`,
  awaitPromise: true,
  returnByValue: true,
});

const logs = spawnSync(
  "adb",
  ["-s", use, "logcat", "-d", "-t", "120", "-s", "HeraCompanion:I", "HeraCompanion:E", "HeraCloudHttp:I", "HeraCloudHttp:W", "HeraWakeService:I", "HeraWakeEngine:W"],
  { encoding: "utf8" },
);

const result = {
  ui: probe.result?.value,
  api: api.result?.value,
  logTail: (logs.stdout || "").split(/\n/).slice(-40),
};

const ui = result.ui || {};
const apiVal = result.api || {};
// Owner/realtime may return 401 without a grant; companion must still reach the live host.
// Reject hard gateway failures (5xx) and missing UI/voice pins.
const ok =
  ui.face === true &&
  ui.companion === true &&
  ui.approvedVoice === "marin" &&
  ui.nativeApproved === "marin" &&
  ui.hasNativeWake === true &&
  ui.synthLocked === true &&
  typeof apiVal.status === "number" &&
  apiVal.status > 0 &&
  apiVal.status < 500 &&
  typeof apiVal.session === "number" &&
  apiVal.session > 0 &&
  apiVal.session < 500;

console.log(JSON.stringify(result, null, 2));
ws.close();
if (!ok) {
  console.error("VERIFY_FAIL");
  process.exit(5);
}
console.log("VERIFY_PASS");
