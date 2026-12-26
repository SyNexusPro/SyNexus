import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera approved Marin voice lock", () => {
  it("pins one OpenAI Marin configuration across web, live session, and TTS", () => {
    const lock = read("src/config/heraApprovedVoice.ts");
    assert.match(lock, /HERA_APPROVED_PROVIDER = "openai"/);
    assert.match(lock, /HERA_APPROVED_VOICE_ID = "marin"/);
    assert.match(lock, /HERA_APPROVED_TTS_MODEL = "gpt-4o-mini-tts"/);
    assert.match(lock, /HERA_APPROVED_LIVE_MODEL = "gpt-live-1.1"/);
    assert.match(lock, /HERA_APPROVED_REALTIME_MODEL = "gpt-realtime-2.1"/);

    const main = read("src/main.tsx");
    assert.match(main, /pinHeraApprovedVoiceOnWindow/);

    const companion = read("src/hera-companion/main.tsx");
    assert.match(companion, /__HERA_APPROVED_VOICE__\s*=\s*"marin"/);

    const session = read("api/_routes/hera/realtime-session.ts");
    assert.match(session, /return HERA_APPROVED_VOICE_ID/);
    assert.match(session, /refusing unauthorized voice substitution/);

    const tts = read("api/_routes/hera/tts.ts");
    assert.match(tts, /voice: HERA_APPROVED_VOICE_ID/);
    assert.doesNotMatch(tts, /\|\| "coral"/);
    assert.doesNotMatch(tts, /21m00Tcm4TlvDq8ikWAM/);

    const stream = read("api/_routes/hera/voice-stream.ts");
    assert.match(stream, /voice: HERA_APPROVED_VOICE_ID/);
    assert.doesNotMatch(stream, /21m00Tcm4TlvDq8ikWAM/);
    assert.doesNotMatch(stream, /api.elevenlabs.io/);
  });

  it("refuses browser and system TTS substitutions on the Hera speech path", () => {
    const voice = read("src/lib/hera/HeraVoice.ts");
    assert.match(voice, /refusing browser TTS fallback/);
    assert.doesNotMatch(voice, /playBrowserSpeech/);
    assert.doesNotMatch(voice, /speakTitan/);

    const hybrid = read("src/lib/hera/voiceProviders.ts");
    assert.match(hybrid, /refusing browser TTS fallback/);

    const chat = read("src/components/OracleSupremeChat.tsx");
    assert.doesNotMatch(chat, /speakTitan\(/);
    assert.match(chat, /voiceOut\.speak/);

    const walk = read("src/components/HeraWalkthrough.tsx");
    assert.match(walk, /heraVoice\.speak/);
    assert.doesNotMatch(walk, /speakTitan/);

    const signup = read("src/components/HeraSignupWalkthrough.tsx");
    assert.match(signup, /heraVoice\.speak/);
    assert.doesNotMatch(signup, /speakTitan/);
  });
});
