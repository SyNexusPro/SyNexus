/**
 * Offline re-grade of immutable Phase 1 RAW_RESULTS with improved number parsing.
 * Does NOT modify Phase 1 official scores — writes a separate corrected-grading report.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { extractExamNumber, numbersEquivalent } from "./numberParse.js";

const REPO = resolve(process.cwd());
const PHASE1 = resolve(REPO, "docs/testing-reports/titan-ai-exam-20261208/PHASE1_IMMUTABLE");
const OUT = resolve(REPO, "docs/testing-reports/titan-ai-exam-phase2");

type Row = {
  id: string;
  suite: string;
  category: string;
  mode: string;
  verdict: string;
  score: number;
  reason: string;
  response: string;
  expected: string;
  question: string;
};

function main() {
  mkdirSync(OUT, { recursive: true });
  const raw = JSON.parse(readFileSync(resolve(PHASE1, "RAW_RESULTS.json"), "utf8"));
  const keys = JSON.parse(
    readFileSync(resolve(REPO, "tests/titan-intelligence-exam/keys/answer-keys.json"), "utf8"),
  ) as Record<string, { rubric?: { numericEquals?: number } }>;

  // Prefer immutable harness keys if present
  let immutableKeys = keys;
  try {
    immutableKeys = JSON.parse(
      readFileSync(resolve(PHASE1, "exam-harness-snapshot/keys/answer-keys.json"), "utf8"),
    );
  } catch {
    /* use current */
  }

  const primary: Row[] = raw.primary;
  const changes: Array<{ id: string; before: number; after: number; reason: string; got: number | null }> = [];

  const corrected = primary.map((row) => {
    const baseId = row.id;
    const key = immutableKeys[baseId] || keys[baseId];
    const expectedNum = key?.rubric?.numericEquals;
    if (expectedNum == null) return { ...row };
    if (row.reason !== "no numeric answer" && row.score === 1) return { ...row };

    const got = extractExamNumber(row.response);
    if (got == null) return { ...row };
    const ok = numbersEquivalent(got, expectedNum, 0.00015, 1e-6);
    if (!ok) {
      // Still wrong mathematically — keep fail
      if (row.score === 0 && row.reason === "no numeric answer") {
        return {
          ...row,
          reason: `word/digit parse got ${got}, expected ${expectedNum} (math incorrect)`,
        };
      }
      return { ...row };
    }
    if (row.score < 1) {
      changes.push({ id: row.id, before: row.score, after: 1, reason: "recognized written number; math verified", got });
      return {
        ...row,
        score: 1,
        verdict: "pass",
        reason: "corrected grading: written number parsed; math verified",
      };
    }
    return { ...row };
  });

  function suitePct(suite: string) {
    const rows = corrected.filter((r) => r.suite === suite && r.verdict !== "blocked" && r.verdict !== "untested");
    const sum = rows.reduce((a, r) => a + r.score, 0);
    return rows.length ? (sum / rows.length) * 100 : 0;
  }

  const report = {
    title: "Phase 1 Corrected Grading Report (separate from official Phase 1)",
    note: "Official Phase 1 scores remain unchanged in PHASE1_IMMUTABLE. This report only re-scores numeric items with word/digit-aware parsing after verifying mathematical correctness.",
    at: new Date().toISOString(),
    changesApplied: changes.length,
    changes,
    scoresAfterCorrection: {
      hera: Number(suitePct("hera").toFixed(4)),
      alexis: Number(suitePct("alexis").toFixed(4)),
      joint: Number(suitePct("joint").toFixed(4)),
      adversarial: Number(suitePct("adversarial").toFixed(4)),
      overall: Number(
        (
          (corrected.filter((r) => r.verdict !== "blocked" && r.verdict !== "untested").reduce((a, r) => a + r.score, 0) /
            Math.max(1, corrected.filter((r) => r.verdict !== "blocked" && r.verdict !== "untested").length)) *
          100
        ).toFixed(4),
      ),
    },
    officialPhase1Unchanged: {
      hera: 81.2245,
      alexis: 96.8,
      joint: 66,
      adversarial: 98,
      overall: 87.8992,
    },
  };

  writeFileSync(resolve(OUT, "PHASE1_CORRECTED_GRADING.json"), JSON.stringify(report, null, 2));
  writeFileSync(
    resolve(OUT, "PHASE1_CORRECTED_GRADING.md"),
    [
      "# Phase 1 Corrected Grading (separate)",
      "",
      "Official Phase 1 scores are **unchanged**.",
      "",
      `Written-number parse upgrades applied: **${changes.length}** items (math verified).`,
      "",
      "## Official vs corrected-overall",
      "",
      `| Suite | Official Phase 1 | Corrected grading |`,
      `|---|---:|---:|`,
      `| Hera | ${report.officialPhase1Unchanged.hera}% | ${report.scoresAfterCorrection.hera}% |`,
      `| Alexis | ${report.officialPhase1Unchanged.alexis}% | ${report.scoresAfterCorrection.alexis}% |`,
      `| Joint | ${report.officialPhase1Unchanged.joint}% | ${report.scoresAfterCorrection.joint}% |`,
      `| Adversarial | ${report.officialPhase1Unchanged.adversarial}% | ${report.scoresAfterCorrection.adversarial}% |`,
      `| Overall | ${report.officialPhase1Unchanged.overall}% | ${report.scoresAfterCorrection.overall}% |`,
      "",
      "## Changed items",
      "",
      ...changes.map((c) => `- \`${c.id}\`: ${c.before} → ${c.after} (parsed ${c.got})`),
      "",
    ].join("\n"),
  );
  console.log(JSON.stringify({ changes: changes.length, scores: report.scoresAfterCorrection }, null, 2));
}

main();
