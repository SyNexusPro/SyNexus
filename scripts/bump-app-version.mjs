/**
 * Bump marketing version + store build numbers together.
 *
 * Scheme: MAJOR.MINOR
 *   - MINOR runs 1 → 12
 *   - After .12, MAJOR increases and MINOR resets to 1
 *   - Example: 1.11 → 1.12 → 2.1 → 2.2 …
 *
 *   npm run version:android
 *   APP_VERSION=1.6 npm run version:android
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const root = process.cwd();
const pkgPath = join(root, "package.json");
const lockPath = join(root, "package-lock.json");
const gradlePath = join(root, "android", "app", "build.gradle");
const iosPbxPath = join(root, "ios", "App", "App.xcodeproj", "project.pbxproj");
const llcPbxPath = join(root, "ios", "SyNexusllc.xcodeproj", "project.pbxproj");
const llcPlistPath = join(root, "ios", "SyNexusllc", "Info.plist");

const MINOR_MAX = 12;

function parseMarketing(version) {
  const parts = String(version).trim().split(".").map((part) => Number(part));
  if (parts.length === 2 && parts.every((n) => Number.isInteger(n) && n >= 0)) {
    return { major: parts[0], minor: parts[1] };
  }
  // Legacy MAJOR.MINOR.PATCH → treat PATCH as the rolling minor slot when MINOR is 0
  if (parts.length === 3 && parts.every((n) => Number.isInteger(n) && n >= 0)) {
    if (parts[1] === 0) return { major: parts[0], minor: parts[2] };
    return { major: parts[0], minor: parts[1] };
  }
  return null;
}

function formatMarketing(major, minor) {
  return `${major}.${minor}`;
}

function nextMarketing(currentName) {
  const parsed = parseMarketing(currentName);
  if (!parsed) {
    throw new Error(`Cannot bump version "${currentName}". Use APP_VERSION=x.y (minor 1–${MINOR_MAX})`);
  }
  let { major, minor } = parsed;
  minor += 1;
  if (minor > MINOR_MAX) {
    major += 1;
    minor = 1;
  }
  return formatMarketing(major, minor);
}

const pkg = JSON.parse(readFileSync(pkgPath, "utf8"));
const currentName = String(pkg.version ?? "0.0");
const override = process.env.APP_VERSION?.trim();
let nextName = override;

if (nextName) {
  const parsed = parseMarketing(nextName);
  if (!parsed || parsed.minor < 1 || parsed.minor > MINOR_MAX) {
    throw new Error(`APP_VERSION must be MAJOR.MINOR with minor 1–${MINOR_MAX} (got "${nextName}")`);
  }
  nextName = formatMarketing(parsed.major, parsed.minor);
} else {
  nextName = nextMarketing(currentName);
}

pkg.version = nextName;
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`);

if (existsSync(lockPath)) {
  const lock = JSON.parse(readFileSync(lockPath, "utf8"));
  lock.version = nextName;
  if (lock.packages?.[""]) lock.packages[""].version = nextName;
  writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`);
}

const gradle = readFileSync(gradlePath, "utf8");
const codeMatch = gradle.match(/versionCode\s+(\d+)/);
if (!codeMatch) {
  throw new Error("versionCode not found in android/app/build.gradle");
}
const nextCode = Number(codeMatch[1]) + 1;
if (!Number.isInteger(nextCode) || nextCode <= 0) {
  throw new Error("Invalid versionCode in android/app/build.gradle");
}

let nextGradle = gradle.replace(/versionCode\s+\d+/, `versionCode ${nextCode}`);
if (!/versionName\s+"[^"]+"/.test(nextGradle)) {
  throw new Error("versionName not found in android/app/build.gradle");
}
nextGradle = nextGradle.replace(/versionName\s+"[^"]+"/, `versionName "${nextName}"`);
writeFileSync(gradlePath, nextGradle);

function bumpIosPbx(path) {
  if (!existsSync(path)) return null;
  let text = readFileSync(path, "utf8");
  const buildMatch = text.match(/CURRENT_PROJECT_VERSION = (\d+);/);
  if (!buildMatch) throw new Error(`CURRENT_PROJECT_VERSION not found in ${path}`);
  const nextBuild = Number(buildMatch[1]) + 1;
  text = text.replace(/CURRENT_PROJECT_VERSION = \d+;/g, `CURRENT_PROJECT_VERSION = ${nextBuild};`);
  text = text.replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${nextName};`);
  writeFileSync(path, text);
  return nextBuild;
}

const iosBuild = bumpIosPbx(iosPbxPath);
bumpIosPbx(llcPbxPath);

if (existsSync(llcPlistPath)) {
  let plist = readFileSync(llcPlistPath, "utf8");
  plist = plist.replace(
    /(<key>CFBundleShortVersionString<\/key>\s*<string>)[^<]+(<\/string>)/,
    `$1${nextName}$2`,
  );
  if (iosBuild != null) {
    plist = plist.replace(
      /(<key>CFBundleVersion<\/key>\s*<string>)[^<]+(<\/string>)/,
      `$1${iosBuild}$2`,
    );
  }
  writeFileSync(llcPlistPath, plist);
}

console.log(
  `Version ${currentName} → ${nextName}` +
    ` (Android versionCode ${nextCode}` +
    (iosBuild != null ? `, iOS build ${iosBuild}` : "") +
    `)`,
);
