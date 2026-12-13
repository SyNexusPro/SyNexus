#!/usr/bin/env node
/**
 * Wireless Hera APK distribution over the local network (no USB).
 * Serves the latest debug APK + update.json so a phone on the same Wi-Fi
 * can download and install without Cursor or a USB cable.
 *
 * Usage: node scripts/serve-hera-companion-apk.mjs
 */
import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { resolve } from "node:path";
import { createHash } from "node:crypto";

const root = process.cwd();
const candidates = [
  resolve(root, "releases/hera-companion-1.14-debug.apk"),
  resolve(root, "releases/hera-companion-1.14/hera-companion-1.14-debug.apk"),
  resolve(root, "releases/hera-companion-1.13-debug.apk"),
  resolve(root, "hera-android/app/build/outputs/apk/debug/app-debug.apk"),
];
const file = candidates.find((p) => existsSync(p));
if (!file) {
  console.error("Build the companion APK first (gradlew assembleDebug).");
  process.exit(1);
}

const gradle = readFileSync(resolve(root, "hera-android/app/build.gradle"), "utf8");
const versionCode = Number((gradle.match(/versionCode\s+(\d+)/) || [])[1] || 0);
const versionName = ((gradle.match(/versionName\s+"([^"]+)"/) || [])[1] || "hera");
const bytes = readFileSync(file);
const sha256 = createHash("sha256").update(bytes).digest("hex");
const port = Number(process.env.HERA_APK_PORT || 8787);

function lanUrls() {
  const urls = [];
  const nets = networkInterfaces();
  for (const rows of Object.values(nets)) {
    for (const row of rows || []) {
      if (row.family === "IPv4" && !row.internal) urls.push(`http://${row.address}:${port}`);
    }
  }
  return urls;
}

const server = createServer((req, res) => {
  const path = (req.url || "/").split("?")[0];
  if (path === "/hera-companion.apk" || path === "/hera-companion/hera-companion.apk") {
    res.writeHead(200, {
      "Content-Type": "application/vnd.android.package-archive",
      "Content-Length": bytes.length,
      "Content-Disposition": 'attachment; filename="hera-companion.apk"',
    });
    res.end(bytes);
    return;
  }
  if (path === "/update.json" || path === "/hera-companion/update.json") {
    const host = req.headers.host || `127.0.0.1:${port}`;
    const body = JSON.stringify(
      {
        versionCode,
        versionName,
        apkUrl: `http://${host}/hera-companion.apk`,
        sha256,
        notes: "Wireless Hera companion install — no USB required.",
      },
      null,
      2,
    );
    res.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(body);
    return;
  }
  res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><meta name=viewport content="width=device-width,initial-scale=1">
  <title>Hera wireless install</title>
  <body style="font:16px/1.4 system-ui;background:#000;color:#fff;padding:24px">
  <h1>Hera</h1>
  <p>Standalone companion ${versionName} (code ${versionCode})</p>
  <p><a style="color:#c9f" href="/hera-companion.apk">Download APK</a></p>
  <p>Size ${(statSync(file).size / 1024 / 1024).toFixed(2)} MB · sha256 ${sha256.slice(0, 16)}…</p>
  <p>On your phone: open this page on Wi-Fi → Download → Install. No USB, no computer app required after that.</p>
  </body>`);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`Hera wireless APK server on port ${port}`);
  for (const url of lanUrls()) console.log(`  ${url}`);
  console.log(`APK: ${file}`);
});
