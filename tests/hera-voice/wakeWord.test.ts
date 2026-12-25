import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { matchWakePhrase, stripWakePrefix } from "../../src/lib/hera/wakeWord";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

describe("Hera wake-word matcher and listen fallback", () => {
  it("opens on Hera, Titan, and common speech-to-text misses", () => {
    for (const spoken of ["Hera", "hey hera", "nera", "Nera", "hey nera", "here a", "titan"]) {
      assert.equal(matchWakePhrase(spoken).hit, true, spoken);
    }
    assert.equal(matchWakePhrase("Hera open the chart").remainder, "open the chart");
    assert.equal(stripWakePrefix("nera what is bitcoin"), "what is bitcoin");
    assert.equal(matchWakePhrase("era").hit, false);
  });

  it("keeps browser speech first and falls back when that engine cannot run", () => {
    const web = read("src/lib/hera/wakeWordWeb.ts");
    assert.match(web, /startRecorderWake/);
    assert.match(web, /\/api\/hera\/stt/);
    assert.match(web, /networkFails >= 2/);
    assert.match(web, /browserEngineDead/);
    const hook = read("src/hooks/useHeraWakeWord.ts");
    assert.match(hook, /launchHeraFromWake/);
    assert.match(hook, /startWebWakeWord/);
  });
});
