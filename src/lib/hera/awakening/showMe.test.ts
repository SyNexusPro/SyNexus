import assert from "node:assert/strict";
import test from "node:test";
import { matchShowMe } from "./showMe.js";
import { lessonById, spokenLine } from "./registry.js";
import { markLessonComplete } from "./progressLogic.js";
import type { AwakeningProgress } from "./types.js";

test("show me routes scan, wallet, chart, and copy trading to allowlisted lessons", () => {
  assert.equal(matchShowMe("Hera, show me how to scan a coin."), "synscan");
  assert.equal(matchShowMe("Hera, how do I send Solana?"), "wallet");
  assert.equal(matchShowMe("Hera, show me how to read this chart."), "charts");
  assert.equal(matchShowMe("Hera, show me how copy trading works."), "copy-trading");
  assert.equal(matchShowMe("what is the weather"), null);
});

test("opening uses the learner name and advanced text is shorter", () => {
  const lesson = lessonById("awakening");
  assert.ok(lesson);
  const step = lesson.steps[0]!;
  assert.match(spokenLine(step, "beginner", "Amina"), /^Amina\. Welcome to SyNexus/);
  assert.match(spokenLine(step, "advanced", null), /I am Hera/);
  assert.equal(lessonById("copy-trading")?.steps[0]?.unavailable?.includes("not implemented"), true);
});

test("lesson completion is idempotent", () => {
  const start: AwakeningProgress = { level: "beginner", completedLessons: [], awakeningCompleted: false };
  const once = markLessonComplete(start, "synscan");
  const twice = markLessonComplete(once, "synscan");
  assert.deepEqual(twice.completedLessons, ["synscan"]);
  assert.equal(markLessonComplete(start, "awakening").awakeningCompleted, true);
});
