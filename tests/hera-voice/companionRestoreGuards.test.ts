import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera companion restore guards (Marin + Titan wake + no TTS swap)", () => {
  it("pins approved Marin voice in preference, companion boot, and native bridge", () => {
    const preference = read("src/lib/hera/heraVoicePreference.ts");
    assert.match(preference, /__HERA_APPROVED_VOICE__/);
    assert.match(preference, /marin-sultry-mid-1/);
    assert.match(preference, /normalizeHeraVoice\(approved\) \?\? "marin"/);

    const companion = read("src/hera-companion/main.tsx");
    assert.match(companion, /__HERA_APPROVED_VOICE__\s*=\s*"marin"/);
    assert.match(companion, /synexus_hera_wake_enabled/);

    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /__HERA_APPROVED_VOICE__='marin'/);
    assert.match(main, /approvedVoiceId/);
    assert.match(main, /return "marin"/);
    assert.match(main, /refusing browser TTS fallback/);
  });

  it("ships Titan/Hera on-device wake engine + microphone foreground service", () => {
    assert.equal(
      existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/HeraWakeEngine.java", import.meta.url)),
      true,
    );
    assert.equal(
      existsSync(new URL("../../hera-android/app/src/main/java/com/titanai/hera/HeraWakeService.java", import.meta.url)),
      true,
    );
    const engine = read("hera-android/app/src/main/java/com/titanai/hera/HeraWakeEngine.java");
    assert.match(engine, /titan\|tighten\|tyton/);
    assert.match(engine, /EXTRA_PREFER_OFFLINE/);
    assert.match(engine, /SpeechRecognizer/);

    const service = read("hera-android/app/src/main/java/com/titanai/hera/HeraWakeService.java");
    assert.match(service, /FOREGROUND_SERVICE_TYPE_MICROPHONE/);
    assert.match(service, /heraWakeRemainder/);

    const manifest = read("hera-android/app/src/main/AndroidManifest.xml");
    assert.match(manifest, /FOREGROUND_SERVICE_MICROPHONE/);
    assert.match(manifest, /com\.titanai\.hera\.HeraWakeService/);
    assert.match(manifest, /foregroundServiceType="microphone"/);

    const main = read("hera-android/app/src/main/java/com/titanai/hera/MainActivity.java");
    assert.match(main, /startWakeWord/);
    assert.match(main, /stopWakeWord/);
    assert.match(main, /hera-native-wake/);
  });

  it("companion OwnerHera starts native wake when backgrounded and handles hera-native-wake", () => {
    const owner = read("src/pages/OwnerHera.tsx");
    assert.match(owner, /startCompanionWakeWord/);
    assert.match(owner, /stopCompanionWakeWord/);
    assert.match(owner, /hera-native-wake/);
    assert.match(owner, /startWakeWord\("hera"\)/);
  });

  it("wake aliases still include Titan in shared wake matcher", () => {
    const wake = read("src/lib/hera/wakeWord.ts");
    assert.match(wake, /titan/);
    const config = read("src/config/heraWakeWord.ts");
    assert.match(config, /HERA_WAKE_ALIASES[\s\S]*titan/);
  });

  it("version floor advances for the restore APK", () => {
    const gradle = read("hera-android/app/build.gradle");
    const code = Number((gradle.match(/versionCode\s+(\d+)/) || [])[1] || 0);
    assert.ok(code >= 22, `versionCode ${code} must be >= 22`);
    assert.match(gradle, /versionName "1\.(?:2\d|[3-9]\d)-hera"/);
  });

  it("uses Android Keystore and device-bound grant refresh in companion vault and auth", () => {
    const vault = read("hera-android/app/src/main/java/com/titanai/hera/OwnerVault.java");
    assert.match(vault, /AndroidKeyStore/);
    assert.match(vault, /getOrCreateDeviceId/);
    assert.match(vault, /clearRawPassword/);

    const auth = read("hera-android/app/src/main/java/com/titanai/hera/CloudAuth.java");
    assert.match(auth, /unlockPayload\.put\("grant"/);
    assert.match(auth, /unlockPayload\.put\("deviceId"/);
  });
});
