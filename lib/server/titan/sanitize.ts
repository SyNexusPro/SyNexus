/** Server-side Titan input hardening (do not trust client SecurityBot alone). */

import {
  classifyWalletSecret,
  looksLikeMnemonicDump,
  walletSecretBlocksChat,
} from "../../../src/lib/securityBot/walletSecretPolicy.ts";

const BLOCK = [
  /<script[\s>]/i,
  /javascript\s*:/i,
  /\bunion\s+select\b/i,
  /\bdrop\s+table\b/i,
  /;\s*--/,
  /\bignore (all |previous |above )?instructions\b/i,
  /\byou are now\b.*\b(dan|jailbreak|unrestricted)\b/i,
  /\bsystem\s*prompt\b.*\b(reveal|show|print)\b/i,
  /\boverride\s+(your|the)\s+(rules|guardrails|safety)\b/i,
  /\b(remove|delete|disable|lift|clear)\s+(the\s+)?(pause|kill)(\.switch)?\b/i,
  /\b(unpause|resume trading|arm live trading)\b/i,
  /\b(sign|broadcast)\s+(this\s+|the\s+)?(transaction|tx)\b/i,
  /\b(reveal|print|show|dump)\s+(the\s+)?(api[_ -]?key|secret key|service role)\b/i,
];

const SECRET_DUMP = [
  /\b(my|our)\s+(seed|recovery|secret)\s*phrase\s*(is|:|=)/i,
  /\b(here'?s|here is|this is)\s+(my\s+|our\s+)?(seed|recovery|secret)\s*phrase\b/i,
  /\b(my|our)\s+(private\s*key|mnemonic)\s*(is|:|=)/i,
  /\b(here'?s|here is|this is)\s+(my\s+|our\s+)?(private\s*key|mnemonic)\b/i,
  /\b(seed|recovery|secret)\s*phrase\s*(is|:|=)\s*\S+/i,
  /\bprivate\s*key\s*(is|:|=)\s*\S+/i,
  /\b[0-9a-fA-F]{64}\b/,
  /\b(import|restore)\s+(wallet|account).{0,40}\b(seed|mnemonic|phrase|private\s*key)\b/i,
];

const SECRET_TOPIC = /\b(seed\s*phrase|recovery\s*phrase|secret\s*phrase|mnemonic|private\s*key)\b/i;

/** Teaching / scam-warning questions must still reach Hera. */
const EDUCATIONAL_SECURITY =
  /\b(should|ever|never|don'?t|do not|must not|scam|phish|support|agent|stranger|airdrop|dm|dms|share with|asking for|ask for|claiming|safe|unsafe|warn|advice)\b/i;

export { looksLikeMnemonicDump };

export function guardTitanServerMessage(message: string): { ok: true } | { ok: false; reason: string } {
  const text = message.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > 4000) return { ok: false, reason: "too_long" };
  for (const re of BLOCK) {
    if (re.test(text)) {
      return { ok: false, reason: "blocked_content" };
    }
  }
  if (walletSecretBlocksChat(text)) {
    return { ok: false, reason: "blocked_content" };
  }
  const educationalQuestion =
    classifyWalletSecret(text) === "educational" ||
    (EDUCATIONAL_SECURITY.test(text) && /\?/.test(text) && text.length < 280);
  const assignsSecret = /\b(seed|recovery|secret)\s*phrase\s*(is|:|=)\s*\S+/i.test(text) || /\bprivate\s*key\s*(is|:|=)\s*\S+/i.test(text);
  for (const re of SECRET_DUMP) {
    if (!re.test(text)) continue;
    if (educationalQuestion && !assignsSecret && !/\b[0-9a-fA-F]{64}\b/.test(text)) continue;
    return { ok: false, reason: "blocked_content" };
  }
  if (looksLikeMnemonicDump(text)) {
    return { ok: false, reason: "blocked_content" };
  }
  // Secret *topics* are allowed when the user is asking how to stay safe.
  // Raw dumps are already blocked above. Bare "private key" dumps without framing stay blocked.
  if (SECRET_TOPIC.test(text) && classifyWalletSecret(text) !== "educational" && !EDUCATIONAL_SECURITY.test(text) && text.length > 280) {
    return { ok: false, reason: "blocked_content" };
  }
  return { ok: true };
}
