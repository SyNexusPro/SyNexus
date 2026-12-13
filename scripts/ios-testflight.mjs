/**
 * Checks the Capacitor iOS app, then archives it for TestFlight when Xcode can sign.
 * The shell loads https://www.synexus.pro. It does not upload by itself.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const project = resolve(root, "ios/App/App.xcodeproj");
const plist = resolve(root, "ios/App/App/Info.plist");
const icon = resolve(root, "ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png");
const archive = resolve(root, "ios/App/build/SyNexus.xcarchive");

function fail(message) {
  console.error(message);
  process.exit(1);
}

function resolveXcodeDeveloperDir() {
  const candidates = [
    process.env.DEVELOPER_DIR,
    "/Applications/Xcode.app/Contents/Developer",
    "/Users/thesynexus/Downloads/Xcode.app/Contents/Developer",
  ].filter(Boolean);

  for (const dir of candidates) {
    if (existsSync(resolve(dir, "usr/bin/xcodebuild"))) return dir;
  }

  try {
    const selected = execFileSync("xcode-select", ["-p"], { encoding: "utf8" }).trim();
    if (selected && !selected.includes("CommandLineTools") && existsSync(resolve(selected, "usr/bin/xcodebuild"))) {
      return selected;
    }
  } catch {
    /* ignore */
  }
  return "";
}

const plistText = existsSync(plist) ? readFileSync(plist, "utf8") : "";
const required = [
  "NSMicrophoneUsageDescription",
  "NSSpeechRecognitionUsageDescription",
  "NSFaceIDUsageDescription",
  "NSCameraUsageDescription",
  "ITSAppUsesNonExemptEncryption",
  "<string>SyNexus</string>",
];
for (const key of required) {
  if (!plistText.includes(key)) fail(`iOS Info.plist is missing ${key}`);
}
if (!existsSync(icon)) fail("iOS app icon is missing.");

const pbx = readFileSync(resolve(root, "ios/App/App.xcodeproj/project.pbxproj"), "utf8");
if (!pbx.includes("PRODUCT_BUNDLE_IDENTIFIER = com.synexus.app;")) {
  fail("Bundle id is not com.synexus.app.");
}

const privacy = resolve(root, "ios/App/App/PrivacyInfo.xcprivacy");
if (!existsSync(privacy)) {
  fail("PrivacyInfo.xcprivacy is missing under ios/App/App/.");
}
if (!pbx.includes("PrivacyInfo.xcprivacy")) {
  fail("PrivacyInfo.xcprivacy is not referenced in the Xcode project.");
}
if (!/DEVELOPMENT_TEAM/.test(pbx)) {
  fail("DEVELOPMENT_TEAM is not configured in the Xcode project.");
}
const teamConfig = resolve(root, "ios/App/Team.xcconfig");
const teamText = existsSync(teamConfig) ? readFileSync(teamConfig, "utf8") : "";
const teamMatch = teamText.match(/APPLE_DEVELOPMENT_TEAM\s*=\s*(\S+)/);
const teamId = teamMatch?.[1] && teamMatch[1] !== "$(APPLE_DEVELOPMENT_TEAM)" ? teamMatch[1] : "";
if (!teamId) {
  fail(
    "Apple Development Team ID is empty.\n" +
      "1. Open Apple Developer → Membership and copy your Team ID\n" +
      "2. Put it in ios/App/Team.xcconfig as APPLE_DEVELOPMENT_TEAM = YOURTEAMID\n" +
      "   (or set the Team in Xcode → Signing & Capabilities)\n" +
      "3. Re-run: npm run ios:testflight\n" +
      "Owner authorization is required before using the organization Team.",
  );
}

const developerDir = resolveXcodeDeveloperDir();
if (!developerDir) {
  fail(
    "The iOS project is ready, but Xcode.app was not found.\n" +
      "Install Xcode (or move it into /Applications), then either:\n" +
      "  sudo xcode-select -s /Applications/Xcode.app/Contents/Developer\n" +
      "or set DEVELOPER_DIR to your Xcode Contents/Developer path and re-run npm run ios:testflight.",
  );
}

const env = { ...process.env, DEVELOPER_DIR: developerDir };
const xcodebuild = resolve(developerDir, "usr/bin/xcodebuild");

let identities = "";
try {
  identities = execFileSync("security", ["find-identity", "-v", "-p", "codesigning"], {
    encoding: "utf8",
  });
} catch {
  identities = "";
}
if (!/Apple (Development|Distribution)/.test(identities)) {
  fail(
    "Xcode is available, but this Mac has no Apple Development / Distribution certificate yet.\n" +
      "1. Open ios/App/App.xcodeproj in Xcode\n" +
      "2. Sign in with your Apple Developer account (Xcode → Settings → Accounts)\n" +
      "3. Select the App target → Signing & Capabilities → Team\n" +
      "4. Enable Automatically manage signing\n" +
      "5. Re-run: npm run ios:testflight",
  );
}

console.log(`Using Xcode at: ${developerDir}`);
console.log("Archiving App scheme (Release) for TestFlight…");

const archiveResult = spawnSync(
  xcodebuild,
  [
    "-project",
    project,
    "-scheme",
    "App",
    "-configuration",
    "Release",
    "-destination",
    "generic/platform=iOS",
    "-archivePath",
    archive,
    "archive",
  ],
  { stdio: "inherit", env },
);

if (archiveResult.status !== 0) {
  fail("xcodebuild archive failed. Fix signing/team errors in Xcode, then retry.");
}

console.log(`Archive ready: ${archive}`);
console.log("Open Xcode → Organizer → Distribute App → App Store Connect / TestFlight.");
