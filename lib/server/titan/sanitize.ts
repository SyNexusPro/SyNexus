/** Server-side Titan input hardening (do not trust client SecurityBot alone). */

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

/** Looks like someone pasting or soliciting a real secret — not asking how to stay safe. */
const SECRET_DUMP = [
  /\b(my|our|here'?s|here is|this is)\s+(my\s+|our\s+)?(seed|recovery|secret)\s*phrase\b/i,
  /\b(my|our|here'?s|here is|this is)\s+(my\s+|our\s+)?(private\s*key|mnemonic)\b/i,
  /\b(seed|recovery|secret)\s*phrase\s*(is|:|=)\s*\S+/i,
  /\bprivate\s*key\s*(is|:|=)\s*\S+/i,
  /\b[0-9a-fA-F]{64}\b/,
  /\b(import|restore|recover)\s+(wallet|account).{0,40}\b(seed|mnemonic|phrase|private\s*key)\b/i,
];

const SECRET_TOPIC = /\b(seed\s*phrase|recovery\s*phrase|secret\s*phrase|mnemonic|private\s*key)\b/i;

/** Teaching / scam-warning questions must still reach Hera. */
const EDUCATIONAL_SECURITY =
  /\b(should|ever|never|don'?t|do not|must not|scam|phish|support|agent|stranger|airdrop|dm|dms|share with|asking for|ask for|claiming|safe|unsafe|warn|advice)\b/i;

function looksLikeMnemonicDump(text: string): boolean {
  // Short questions about seed safety are not dumps.
  if (/\?/.test(text) && text.length < 220) return false;
  if (!SECRET_TOPIC.test(text)) return false;
  // Prefer the clause after "is" / ":" — that's where pasted words land.
  const after = text.split(/:\s*|\bis\b/i).slice(1).join(" ");
  const candidate = (after.trim() || text).toLowerCase().replace(/[^a-z\s]/g, " ");
  const words = candidate.split(/\s+/).filter((w) => w.length >= 3 && w.length <= 8);
  // 12+ short words after a secret topic is almost always a pasted mnemonic.
  let run = 0;
  for (const w of words) {
    if (/^[a-z]+$/.test(w)) {
      run += 1;
      if (run >= 12) return true;
    } else {
      run = 0;
    }
  }
  return false;
}

export function guardTitanServerMessage(message: string): { ok: true } | { ok: false; reason: string } {
  const text = message.trim();
  if (!text) return { ok: false, reason: "empty" };
  if (text.length > 4000) return { ok: false, reason: "too_long" };
  for (const re of BLOCK) {
    if (re.test(text)) {
      return { ok: false, reason: "blocked_content" };
    }
  }
  const educationalQuestion = EDUCATIONAL_SECURITY.test(text) && /\?/.test(text) && text.length < 280;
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
  if (SECRET_TOPIC.test(text) && !EDUCATIONAL_SECURITY.test(text) && text.length > 280) {
    return { ok: false, reason: "blocked_content" };
  }
  return { ok: true };
}
