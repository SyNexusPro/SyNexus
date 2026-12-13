#!/usr/bin/env node
/**
 * Build standalone Hera companion UI into hera-android assets.
 * Does not deploy. Does not touch production SyNexus dist/.
 * Does not modify verified face/voice source files.
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync, cpSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

const root = process.cwd();
const outDir = resolve(root, "hera-android/app/src/main/assets/www");

function readEnvFile(path) {
  if (!existsSync(path)) return {};
  const out = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    let v = t.slice(i + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
    out[t.slice(0, i).trim()] = v;
  }
  return out;
}

console.log("Building Hera companion assets…");
const build = spawnSync("npx", ["vite", "build", "--config", "vite.hera.config.ts"], {
  cwd: root,
  stdio: "inherit",
  env: process.env,
});
if (build.status !== 0) process.exit(build.status || 1);

const faceSrc = resolve(root, "public/hera");
const faceDst = resolve(outDir, "hera");
if (existsSync(faceSrc)) {
  mkdirSync(faceDst, { recursive: true });
  cpSync(faceSrc, faceDst, { recursive: true });
}

const htmlPath = resolve(outDir, "hera.html");
if (!existsSync(htmlPath)) {
  console.error("hera.html missing from companion build output");
  process.exit(1);
}

let html = readFileSync(htmlPath, "utf8");
html = html.replace(/(src|href)="\/assets\//g, '$1="./assets/');
html = html.replace(/(src|href)="\/hera\//g, '$1="./hera/');
if (!html.includes("data-hera")) {
  html = html.replace(
    "<head>",
    `<head>
    <base data-hera="1" href="https://appassets.androidplatform.net/assets/www/" />
    <script>
      window.__titanHeraOwner = true;
      window.__HERA_API_ORIGIN__ = "https://www.synexus.pro";
      document.documentElement.classList.add("native-shell", "native-android", "hera-companion");
    </script>`,
  );
}
writeFileSync(htmlPath, html);

const env = { ...readEnvFile(resolve(root, ".env.local")), ...process.env };
const supabaseUrl = (env.VITE_SUPABASE_URL || env.SUPABASE_URL || "").trim();
const supabaseAnon = (
  env.VITE_SUPABASE_ANON_KEY ||
  env.VITE_SUPABASE_PUBLISHABLE_KEY ||
  env.SUPABASE_PUBLISHABLE_KEY ||
  env.SUPABASE_ANON_KEY ||
  ""
).trim();

const gradle = readFileSync(resolve(root, "hera-android/app/build.gradle"), "utf8");
const versionCode = Number((gradle.match(/versionCode\s+(\d+)/) || [])[1] || 0);
const versionName = ((gradle.match(/versionName\s+"([^"]+)"/) || [])[1] || "hera");

writeFileSync(
  resolve(outDir, "hera-cloud.json"),
  `${JSON.stringify(
    {
      apiOrigin: "https://www.synexus.pro",
      supabaseUrl,
      supabaseAnonKey: supabaseAnon,
      updateManifestUrl: "https://www.synexus.pro/hera-companion/update.json",
      versionCode,
      versionName,
      standalone: true,
      requiresUsb: false,
      requiresLocalDevServer: false,
    },
    null,
    2,
  )}\n`,
);

writeFileSync(
  resolve(outDir, "BUILD.txt"),
  [
    `builtAt=${new Date().toISOString()}`,
    `source=${root}`,
    `apiOrigin=https://www.synexus.pro`,
    `entry=hera.html`,
    `versionCode=${versionCode}`,
    `versionName=${versionName}`,
    `standalone=true`,
  ].join("\n") + "\n",
);

const releaseDir = resolve(root, "releases/hera-companion");
mkdirSync(releaseDir, { recursive: true });
const updateManifest = `${JSON.stringify(
  {
    versionCode,
    versionName,
    apkUrl: "https://www.synexus.pro/hera-companion/hera-companion.apk",
    notes: "Standalone Hera companion — cloud-connected, no USB or local Vite required.",
  },
  null,
  2,
)}\n`;
writeFileSync(resolve(releaseDir, "update.json"), updateManifest);
// Public path is what Vercel serves; SPA rewrite excludes /hera-companion/*.
const publicCompanionDir = resolve(root, "public/hera-companion");
mkdirSync(publicCompanionDir, { recursive: true });
writeFileSync(resolve(publicCompanionDir, "update.json"), updateManifest);

console.log(`Companion assets ready at ${outDir}`);
