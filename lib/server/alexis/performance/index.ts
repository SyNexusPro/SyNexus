export { diagnosePaperTrades } from "./diagnostics.js";
export { specialistVotes, resolveConsensus } from "./specialistConsensus.js";
export { computeMarketFeatures } from "./marketFeatures.js";
export { CANDIDATE_STRATEGIES, BASELINE_STRATEGY } from "./strategies.js";
export { evaluateImprovedPaper, pricesToCandles, baselineStrategyFor } from "./engine.js";
export { runWalkForward } from "./walkForward.js";
export { buildJournalRecord, persistJournalRecord, readJournalRecords } from "./tradeJournal.js";
export {
  createEmptyLesson,
  learnFromClosedTrade,
  learnFromEngineStats,
  shouldBlockRegime,
  accuracyForVotes,
} from "./journalLearner.js";
export type { AlexisLesson } from "./journalLearner.js";
export {
  applyPromotedPaperRules,
  getPromotedPaperOverlay,
  PROMOTED_PAPER_ASSETS,
  SOL_NATIVE_MINT,
} from "../promotedPaperPolicy.js";
