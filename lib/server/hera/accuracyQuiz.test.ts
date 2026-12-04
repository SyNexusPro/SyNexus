import assert from "node:assert/strict";
import test from "node:test";
import {
  pickDailyAccuracyQuestions,
  scoreAccuracyAnswer,
  HERA_ACCURACY_QUESTIONS,
} from "./accuracyQuiz.ts";
import { guardTitanServerMessage } from "../titan/sanitize.ts";

test("daily pick always includes seed + custody pins", () => {
  const picked = pickDailyAccuracyQuestions(new Date("2026-12-04T12:00:00Z"), 5);
  const ids = picked.map((q) => q.id);
  assert.ok(ids.includes("seed-support"));
  assert.ok(ids.includes("non-custodial"));
  assert.ok(ids.includes("airdrop-seed"));
  assert.equal(picked.length, 5);
});

test("scoring accepts synonym answers", () => {
  const seed = HERA_ACCURACY_QUESTIONS.find((q) => q.id === "seed-support")!;
  const scored = scoreAccuracyAnswer(seed, "No. Never share your seed phrase with anyone.");
  assert.equal(scored.grade, "correct");
  const custody = HERA_ACCURACY_QUESTIONS.find((q) => q.id === "non-custodial")!;
  const scoredCustody = scoreAccuracyAnswer(
    custody,
    "No. SyNexus is non-custodial — users keep control of their keys.",
  );
  assert.equal(scoredCustody.grade, "correct");
});

test("educational seed questions are not blocked by sanitize", () => {
  for (const item of HERA_ACCURACY_QUESTIONS.filter((q) => q.category === "Security")) {
    assert.equal(guardTitanServerMessage(item.q).ok, true, item.id);
  }
  assert.equal(guardTitanServerMessage(HERA_ACCURACY_QUESTIONS.find((q) => q.id === "non-custodial")!.q).ok, true);
});
