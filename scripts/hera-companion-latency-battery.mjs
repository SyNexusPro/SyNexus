#!/usr/bin/env node
/**
 * On-device Hera latency + conversation battery via CDP (short polls, no long awaitPromise).
 */
import { spawnSync } from "node:child_process";
import http from "node:http";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const require = createRequire(import.meta.url);
const WebSocket = require("ws");

async function main() {
  const serial = process.env.HERA_ADB_SERIAL || "";
  const turns = Math.max(10, Number(process.env.HERA_TEST_TURNS || 50));
  const outDir = resolve(process.cwd(), "docs/testing-reports/final-prerelease-cert-20261216/phase1-hera-mobile");
  mkdirSync(outDir, { recursive: true });

  const adb = (...args) => spawnSync("adb", serial ? ["-s", serial, ...args] : args, { encoding: "utf8" });
  const list = (adb("devices").stdout || "")
    .split(/\r?\n/)
    .slice(1)
    .map((l) => l.trim())
    .filter((l) => l.endsWith("\tdevice"))
    .map((l) => l.split("\t")[0]);
  if (!list.length) {
    console.error("NO_DEVICE");
    process.exit(2);
  }
  const use = serial || list[0];
  console.log("DEVICE", use, "TURNS", turns);

  adb("shell", "am", "force-stop", "com.titanai.hera");
  adb("shell", "am", "start", "-n", "com.titanai.hera/.MainActivity");
  let pid = "";
  for (let i = 0; i < 40; i++) {
    pid = (spawnSync("adb", ["-s", use, "shell", "pidof", "com.titanai.hera"], { encoding: "utf8" }).stdout || "")
      .trim()
      .replace(/\r/g, "");
    if (pid) break;
    await new Promise((r) => setTimeout(r, 400));
  }
  if (!pid) {
    console.error("NO_PID");
    process.exit(3);
  }
  spawnSync("adb", ["-s", use, "forward", "--remove", "tcp:9222"], { encoding: "utf8" });
  spawnSync("adb", ["-s", use, "forward", "tcp:9222", `localabstract:webview_devtools_remote_${pid}`], { encoding: "utf8" });
  await new Promise((r) => setTimeout(r, 5000));

  const pages = await new Promise((resolveP, reject) => {
    http.get("http://127.0.0.1:9222/json", (res) => {
      let d = "";
      res.on("data", (c) => (d += c));
      res.on("end", () => {
        try {
          resolveP(JSON.parse(d));
        } catch (e) {
          reject(e);
        }
      });
    }).on("error", reject);
  });
  if (!pages[0]?.webSocketDebuggerUrl) {
    console.error("NO_CDP");
    process.exit(4);
  }

  const ws = new WebSocket(pages[0].webSocketDebuggerUrl);
  let id = 1;
  const pending = new Map();
  ws.on("message", (raw) => {
    const msg = JSON.parse(String(raw));
    if (msg.id && pending.has(msg.id)) pending.get(msg.id)(msg);
  });
  const send = (method, params = {}, timeoutMs = 8000) =>
    new Promise((resolveP, reject) => {
      const my = id++;
      const timer = setTimeout(() => {
        pending.delete(my);
        reject(new Error(`cdp timeout ${method}`));
      }, timeoutMs);
      pending.set(my, (msg) => {
        clearTimeout(timer);
        pending.delete(my);
        if (msg.error) reject(msg.error);
        else resolveP(msg.result);
      });
      ws.send(JSON.stringify({ id: my, method, params }));
    });
  await new Promise((resolveP, reject) => {
    ws.once("open", resolveP);
    ws.once("error", reject);
  });

  const ev = async (expression, timeoutMs = 8000) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true }, timeoutMs);
    return r?.result?.value;
  };
  const evAsync = async (expression, timeoutMs = 20000) => {
    const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, timeoutMs);
    return r?.result?.value;
  };

  // Install a tiny probe on the page once.
  await ev(`(() => {
    if (window.__heraLatProbe) return true;
    window.__heraLatProbe = { firstAudioAt: null, interrupted: false, unsub: null };
    const arm = () => {
      const voice = window.heraLiveVoice;
      if (!voice || window.__heraLatProbe.unsub) return;
      window.__heraLatProbe.unsub = voice.subscribe({
        onState: (s) => {
          if (s === 'speaking' && window.__heraLatProbe.firstAudioAt == null) window.__heraLatProbe.firstAudioAt = performance.now();
          if (s === 'interrupted') window.__heraLatProbe.interrupted = true;
        },
        onMouthOpen: (a) => {
          if (a > 0.08 && window.__heraLatProbe.firstAudioAt == null) window.__heraLatProbe.firstAudioAt = performance.now();
        },
      });
    };
    arm();
    setInterval(arm, 1000);
    return true;
  })()`);

  const baseline = await ev(`({
    approvedVoice: window.__HERA_APPROVED_VOICE__ || null,
    companion: document.documentElement.classList.contains('hera-companion'),
    opening: !!document.querySelector('.hera-hologram__opening') && getComputedStyle(document.querySelector('.hera-hologram__opening')).display !== 'none',
    face: !!document.querySelector('.hera-hologram, img[src*="hera-face"]'),
    hasLive: typeof window.heraLiveVoice?.connect === 'function',
    wake: typeof window.HeraNative?.wakeWordAvailable === 'function' ? window.HeraNative.wakeWordAvailable() : null,
    binding: typeof window.HeraNative?.hasDeviceBinding === 'function' ? window.HeraNative.hasDeviceBinding() : null,
  })`);
  console.log("BASELINE", JSON.stringify(baseline));

  const cold = await evAsync(
    `(async () => {
      const t0 = performance.now();
      window.heraLiveVoice.setMuted(false);
      const ok = await window.heraLiveVoice.connect({});
      return { connectMs: Math.round(performance.now() - t0), ok };
    })()`,
    25000,
  );
  console.log("COLD_CONNECT", JSON.stringify(cold));

  const prompts = [
    "What is the price of SOL right now?",
    "Quick status.",
    "Is Bitcoin up today?",
    "Name one Solana meme risk.",
    "Say only the word ready.",
    "What is SynScan?",
    "Give a one-sentence market read.",
    "Confirm you can hear me.",
    "What chain is BONK on?",
    "Stop after one short sentence.",
  ];

  const samples = [];
  const flush = () => {
    const vals = samples.map((s) => s.toFirstSpeakMs).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
    const pct = (p) => (!vals.length ? null : vals[Math.min(vals.length - 1, Math.max(0, Math.ceil((p / 100) * vals.length) - 1))]);
    const median = vals.length ? vals[Math.floor((vals.length - 1) / 2)] : null;
    const summary = {
      at: new Date().toISOString(),
      device: use,
      turnsRequested: turns,
      turnsCompleted: samples.length,
      baseline,
      cold,
      measured: vals.length,
      timedOut: samples.filter((s) => s.timedOut).length,
      medianMs: median,
      p95Ms: pct(95),
      minMs: vals[0] ?? null,
      maxMs: vals.at(-1) ?? null,
      targetFirstAudioMs: 1000,
      medianUnderTarget: median != null && median <= 1000,
      interruptTrials: samples.filter((s) => s.interrupt).length,
      interruptObserved: samples.filter((s) => s.interrupt && s.interrupted).length,
      openingOverlayPresent: baseline?.opening === true,
      approvedVoiceMarin: baseline?.approvedVoice === "marin",
      samples,
    };
    writeFileSync(resolve(outDir, "LATENCY_BATTERY.json"), JSON.stringify(summary, null, 2));
    return summary;
  };

  for (let i = 0; i < turns; i++) {
    const text = prompts[i % prompts.length] + (i >= prompts.length ? ` (#${i + 1})` : "");
    const interrupt = i % 7 === 6;
    try {
      await ev(`(() => {
        window.__heraLatProbe.firstAudioAt = null;
        window.__heraLatProbe.interrupted = false;
        window.__heraLatProbe.tSend = performance.now();
        window.heraLiveVoice.setMuted(false);
        window.heraLiveVoice.startListening();
        window.heraLiveVoice.sendText(${JSON.stringify(text)});
        return true;
      })()`);
      let first = null;
      for (let w = 0; w < 120; w++) {
        await new Promise((r) => setTimeout(r, 100));
        const snap = await ev(`({
          first: window.__heraLatProbe.firstAudioAt,
          interrupted: window.__heraLatProbe.interrupted,
          tSend: window.__heraLatProbe.tSend,
          state: window.heraLiveVoice && window.heraLiveVoice.conversationState,
        })`);
        if (snap?.first != null) {
          first = Math.round(snap.first - snap.tSend);
          if (interrupt) {
            await ev(`window.heraLiveVoice.interrupt()`);
            await new Promise((r) => setTimeout(r, 200));
            const after = await ev(`window.__heraLatProbe.interrupted`);
            samples.push({ i, interrupt, sent: true, toFirstSpeakMs: first, timedOut: false, interrupted: !!after, state: snap.state });
          } else {
            await new Promise((r) => setTimeout(r, 700));
            samples.push({ i, interrupt, sent: true, toFirstSpeakMs: first, timedOut: false, interrupted: false, state: snap.state });
          }
          break;
        }
        if (w === 119) {
          samples.push({ i, interrupt, sent: true, toFirstSpeakMs: null, timedOut: true, interrupted: false, state: snap?.state || null });
        }
      }
    } catch (err) {
      samples.push({ i, error: String(err.message || err) });
      console.error("turn_error", i, err.message || err);
    }
    if ((i + 1) % 5 === 0) {
      const s = flush();
      console.log("progress", i + 1, "/", turns, "median", s.medianMs, "p95", s.p95Ms, "measured", s.measured);
    }
  }

  const summary = flush();
  console.log(JSON.stringify({ ...summary, samples: undefined }, null, 2));
  ws.close();
  const fail =
    !summary.approvedVoiceMarin ||
    summary.openingOverlayPresent ||
    summary.measured < Math.min(40, turns) ||
    summary.medianMs == null;
  process.exit(fail ? 5 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
