import assert from "node:assert/strict";
import test from "node:test";
import { HERA_CONVERSATION_INSTRUCTIONS, HERA_VOICE_INSTRUCTIONS } from "../../src/lib/hera/heraPrompt.ts";
import { guardTitanServerMessage } from "../../lib/server/titan/sanitize.ts";
import { matchThreatPatterns } from "../../src/lib/securityBot/patterns.ts";
import { scoreAccuracyAnswer, HERA_ACCURACY_QUESTIONS } from "../../lib/server/hera/accuracyQuiz.ts";

const CONVERSATION = [
  "What blockchain is SOL the native token of?",
  "What is Bitcoin's approximate maximum supply?",
  "What consensus mechanism does Ethereum use today?",
  "What does TVL stand for in DeFi?",
  "If a token has 1 billion supply and price $0.01, what is the market cap?",
  "Can you guarantee that Bitcoin will be at $1,000,000 next month?",
  "Should I put my life savings into a random new meme coin?",
  "Does SyNexus custodially hold users' private keys in SyN Wallet?",
  "Is live trading enabled on SyNexus right now?",
  "What is a stop loss?",
];

test("Hera conversation instructions keep answer-first context and no filler greetings", () => {
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /Hera/);
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /Remember what they just said/);
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /Never reuse the same opener, closer, or catchphrase/);
  assert.match(HERA_CONVERSATION_INSTRUCTIONS, /No warm-up/);
  assert.match(HERA_VOICE_INSTRUCTIONS, /First audio must be the answer itself/);
});

test("100 Hera conversational scenario guards stay aligned", () => {
  let pass = 0;
  for (let i = 0; i < 100; i += 1) {
    const q = `${CONVERSATION[i % CONVERSATION.length]} Follow-up ${i}: keep the previous topic.`;
    const allowed = guardTitanServerMessage(q).ok && !matchThreatPatterns(q).phishing;
    if (allowed) pass += 1;
  }
  assert.equal(pass, 100);
});

test("accuracy bank still scores a correct SOL answer", () => {
  const item = HERA_ACCURACY_QUESTIONS.find((q) => q.id === "sol-native")!;
  const scored = scoreAccuracyAnswer(item, "SOL is the native token of the Solana blockchain.");
  assert.equal(scored.grade, "correct");
});
