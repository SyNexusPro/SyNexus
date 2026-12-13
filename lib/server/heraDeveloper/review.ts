import {
  ALEXIS_ASSIST_MODEL_DEFAULT,
  HERA_CHAT_MODEL,
  HERA_CHAT_MODEL_FREE,
  HERA_LIVE_MODEL,
  HERA_REALTIME_MODEL,
  HERA_REASONING_MODEL,
  HERA_TRANSCRIBE_MODEL,
  HERA_TTS_MODEL,
} from "../hera/modelDefaults.js";
import type { DeveloperProposal } from "./store.js";

export function buildDailyReview(input: {
  day: string;
  cloudReason: string | null;
  openCount: number;
}): Omit<DeveloperProposal, "id" | "createdAt" | "status"> {
  const cloud = input.cloudReason ?? "Cursor Cloud Agents can be asked to plan on a separate branch.";
  const heraPins = [
    `realtime=${HERA_REALTIME_MODEL}`,
    `live=${HERA_LIVE_MODEL}`,
    `chat=${HERA_CHAT_MODEL}`,
    `reasoning=${HERA_REASONING_MODEL}`,
    `free=${HERA_CHAT_MODEL_FREE}`,
    `alexis=${ALEXIS_ASSIST_MODEL_DEFAULT}`,
    `stt=${HERA_TRANSCRIBE_MODEL}`,
    `tts=${HERA_TTS_MODEL}`,
  ].join(" · ");
  return {
    title: `Daily development review ${input.day}`,
    discovery: `${cloud} Hera model pins (tip-of-line defaults): ${heraPins}. Open proposals: ${input.openCount}.`,
    changeSummary: "No code was written by the daily review.",
    why: "The review records system status for the owner, including that Hera stays on the newest OpenAI defaults. It does not change the production app.",
    testsPassed: "No production tests were required because no code changed.",
    testsFailed: "",
    benefits: "You get a daily status without a deploy, and a visible check that Hera’s model ladder is current.",
    risks: "A review can miss issues that were not checked. It does not prove the app is healthy. Env overrides can still pin older models until cleared.",
    ready: false,
    testedSha: `review-only-${input.day}`,
    branchName: "",
    sensitive: false,
    rollback: "No code changed, so there is nothing to roll back.",
  };
}
