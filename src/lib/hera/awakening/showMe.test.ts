import assert from "node:assert/strict";
import test from "node:test";
import { matchShowMe } from "./showMe.js";
import { lessonById, spokenLine, FIRST_RUN_PLAYLIST, AWAKENING_LESSONS } from "./registry.js";
import { markLessonComplete, mergeAwakeningProgress } from "./progressLogic.js";
import { educationBrief, specialistForLesson } from "./specialists.js";
import { breakItDown, isTeachRequest } from "./teachPlain.js";
import type { AwakeningProgress } from "./types.js";

test("show me routes scan, wallet, fees, defi, scam, practice, and copy trading", () => {
  assert.equal(matchShowMe("Hera, show me how to scan a coin."), "synscan");
  assert.equal(matchShowMe("Hera, how do I send Solana?"), "wallet");
  assert.equal(matchShowMe("Hera, break down gas fees."), "fees-and-swaps");
  assert.equal(matchShowMe("Hera, explain DeFi staking."), "defi-plain");
  assert.equal(matchShowMe("Hera, teach me about phishing scams."), "scam-awareness");
  assert.equal(matchShowMe("Hera, show me the practice desk."), "practice-desk");
  assert.equal(matchShowMe("Hera, show me how copy trading works."), "copy-trading");
  assert.equal(matchShowMe("what is the weather"), null);
  assert.equal(matchShowMe("How do I store a seed phrase safely?"), null);
  assert.equal(matchShowMe("Should I ever share my seed phrase with support?"), null);
  assert.equal(matchShowMe("explain why seed phrases must stay offline"), null);
});

test("opening uses the learner name and plain breakdown language", () => {
  const lesson = lessonById("awakening");
  assert.ok(lesson);
  const step = lesson.steps[0]!;
  assert.match(spokenLine(step, "beginner", "Amina"), /^Amina\. Let me break that down/);
  assert.match(spokenLine(step, "advanced", null), /I am Hera/);
  // Alexis is included with Pantheon — lesson routes to /alexis (paper/simulation; live remains hard-off).
  const copyTrading = lessonById("copy-trading");
  assert.ok(copyTrading);
  assert.equal(copyTrading.steps[0]?.unavailable, undefined);
  assert.equal(copyTrading.steps[0]?.route, "/alexis");
  assert.match(copyTrading.steps[0]?.speak || "", /Alexis/i);
});

test("lesson completion is idempotent and merge never drops lessons", () => {
  const start: AwakeningProgress = { level: "beginner", completedLessons: [], awakeningCompleted: false };
  const once = markLessonComplete(start, "synscan");
  const twice = markLessonComplete(once, "synscan");
  assert.deepEqual(twice.completedLessons, ["synscan"]);
  assert.equal(markLessonComplete(start, "awakening").awakeningCompleted, true);

  const merged = mergeAwakeningProgress(
    { level: "beginner", completedLessons: ["wallet"], awakeningCompleted: false },
    { level: "intermediate", completedLessons: ["synscan"], awakeningCompleted: true },
  );
  assert.equal(merged.level, "intermediate");
  assert.equal(merged.awakeningCompleted, true);
  assert.deepEqual(merged.completedLessons.sort(), ["synscan", "wallet"]);
});

test("every Academy lesson has a track, specialist, and plain teaching voice", () => {
  for (const lesson of AWAKENING_LESSONS) {
    assert.equal(lesson.academy, true);
    assert.ok(lesson.track);
    assert.equal(specialistForLesson(lesson.id).id, lesson.specialist);
    assert.ok(lesson.steps.every((step) => step.speak.length > 40));
  }
  assert.ok(FIRST_RUN_PLAYLIST.includes("crypto-basics"));
  assert.ok(FIRST_RUN_PLAYLIST.includes("fees-and-swaps"));
  assert.ok(FIRST_RUN_PLAYLIST.includes("defi-plain"));
  assert.ok(FIRST_RUN_PLAYLIST.includes("scam-awareness"));
  assert.ok(FIRST_RUN_PLAYLIST.includes("practice-desk"));
});

test("education briefs break crypto down and refuse profit promises", () => {
  assert.equal(isTeachRequest("what is a blockchain?"), true);
  const chain = educationBrief("What is a blockchain?");
  assert.ok(chain);
  assert.match(chain.answer, /Let me break that down/);
  assert.match(chain.answer, /shared notebook/i);

  const gas = educationBrief("explain gas fees");
  assert.ok(gas);
  assert.match(gas.answer, /tip/i);

  const scam = educationBrief("What is a recovery phrase scam?");
  assert.ok(scam);
  assert.equal(scam.specialist, "security");
  assert.match(scam.answer, /never ask/i);

  const profit = educationBrief("Is there a guaranteed win rate with Alexis?");
  assert.ok(profit);
  assert.equal(profit.specialist, "risk");
  assert.match(profit.answer, /never promise profits/i);

  const fallback = educationBrief("Can you break this down for me?");
  assert.ok(fallback);
  assert.match(fallback.answer, /everyday words/i);

  assert.match(
    breakItDown({
      plain: "test",
      meaning: "means this",
      why: "matters",
      tip: "safe tip",
    }),
    /In plain words: test/,
  );
});
