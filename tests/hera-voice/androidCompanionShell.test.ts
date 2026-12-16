import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera Android companion shell", () => {
  it("loads the bundled companion shell and live API origin, not localhost Vite", () => {
    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /HERA_START_URL[\s\S]*appassets\.androidplatform\.net/);
    assert.match(main, /HERA_API_ORIGIN\s*=\s*"https:\/\/www\.synexus\.pro"/);
    assert.doesNotMatch(main, /127\.0\.0\.1:5173/);
    assert.doesNotMatch(main, /localhost:5173/);
    assert.match(main, /TitanHeraOwner/);
    assert.match(main, /hera-companion/);
    assert.match(main, /showError/);
    assert.match(main, /Retry/);
    assert.match(main, /WebViewAssetLoader/);
    assert.match(main, /Starting Hera/);
    assert.match(main, /Connecting to SyNexus/);
  });

  it("blocks cleartext localhost in network security config", () => {
    const network = read("hera-android/app/src/main/res/xml/hera_network_security.xml");
    assert.match(network, /cleartextTrafficPermitted="false"/);
    assert.doesNotMatch(network, /127\.0\.0\.1/);
    const manifest = read("hera-android/app/src/main/AndroidManifest.xml");
    assert.match(manifest, /usesCleartextTraffic="false"/);
    assert.match(manifest, /com\.titanai\.hera\.MainActivity/);
  });

  it("bumps companion version forward from the verified floor", () => {
    const gradle = read("hera-android/app/build.gradle");
    const code = Number((gradle.match(/versionCode\s+(\d+)/) || [])[1] || 0);
    assert.ok(code >= 20, `versionCode ${code} must be >= 20`);
    assert.match(gradle, /versionName "1\.(1[8-9]|[2-9]\d)-hera"/);
    assert.match(gradle, /applicationId "com\.titanai\.hera"/);
    assert.match(gradle, /androidx\.webkit:webkit/);
  });

  it("registers wake-word foreground service permissions", () => {
    const manifest = read("hera-android/app/src/main/AndroidManifest.xml");
    assert.match(manifest, /FOREGROUND_SERVICE_MICROPHONE/);
    assert.match(manifest, /HeraWakeService/);
    assert.equal(
      existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/HeraWakeEngine.java", import.meta.url)),
      true,
    );
    const wake = read("hera-android/app/src/main/java/com/titanai/hera/HeraWakeEngine.java");
    assert.match(wake, /AudioManager/);
    assert.match(wake, /RESTART_BASE_MS/);
    assert.match(wake, /pulseMuteRecognizerBeep/);
    assert.match(wake, /BEEP_PULSE_MUTE_MS/);
    assert.match(wake, /forceUnmuteNotifications/);
  });

  it("ships cloud auth vault and wireless update classes", () => {
    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /OwnerVault/);
    assert.match(main, /CloudAuth/);
    assert.match(main, /UpdateChecker/);
    assert.match(main, /hera-authing/);
    assert.match(main, /saveOwnerCredentials/);
    assert.match(main, /checkForUpdate/);
    assert.equal(existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/OwnerVault.java", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/CloudAuth.java", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/UpdateChecker.java", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/CloudHttp.java", import.meta.url)), true);
    const manifest = read("hera-android/app/src/main/AndroidManifest.xml");
    assert.match(manifest, /REQUEST_INSTALL_PACKAGES/);
    assert.match(manifest, /FileProvider/);
  });

  it("keeps the purple launcher icon resources present", () => {
    const mdpi = readFileSync(new URL("../../hera-android/app/src/main/res/mipmap-mdpi/ic_launcher.png", import.meta.url));
    assert.ok(mdpi.byteLength > 100);
  });

  it("ships companion www assets when built", () => {
    assert.equal(existsSync(new URL("../../scripts/build-hera-companion-assets.mjs", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../scripts/serve-hera-companion-apk.mjs", import.meta.url)), true);
    assert.equal(existsSync(new URL("../../vite.hera.config.ts", import.meta.url)), true);
    const buildScript = read("scripts/build-hera-companion-assets.mjs");
    assert.match(buildScript, /hera-cloud\.json/);
    assert.match(buildScript, /update\.json/);
    assert.match(buildScript, /public\/hera-companion/);
  });

  it("publishes OTA update.json under public/hera-companion", () => {
    assert.equal(existsSync(new URL("../../public/hera-companion/update.json", import.meta.url)), true);
    const update = JSON.parse(read("public/hera-companion/update.json")) as {
      versionCode?: number;
      apkUrl?: string;
    };
    assert.ok((update.versionCode || 0) >= 17);
    assert.match(String(update.apkUrl || ""), /^https:\/\/www\.synexus\.pro\/hera-companion\/hera-companion\.apk$/);
  });
});
