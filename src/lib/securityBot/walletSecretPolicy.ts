/**
 * Shared wallet-secret classification for Hera chat.
 * Educational and recovery questions must reach Hera.
 * Credential dumps, paste requests, and phishing solicitations stay blocked.
 * Never treat a blocked dump as something to echo, store, or send onward.
 */

const SECRET_TOPIC =
  /\b(seed\s*phrases?|recovery\s*phrases?|secret\s*phrases?|mnemonics?|private\s*keys?|secret\s*recovery)\b/i;

const EDUCATIONAL =
  /\b(should|ever|never|don'?t|do not|must not|scam|phish|support|agent|stranger|asking|ask for|claiming|safe|unsafe|warn|advice|what|why|how|explain|mean|means|lost|lose|protect|keep)\b/i;

const SOLICIT =
  /\b((paste|send|share|enter|type|provide|submit|upload|give|tell)\b.{0,40}\b(seed|recovery|mnemonic|private\s*key)|(seed|recovery|mnemonic|private\s*key).{0,40}\b(paste|send|share|enter|type|here|below))\b/i;

const ASSIGNED_SECRET =
  /\b(((my|our)\s+(seed|recovery|secret)\s*phrase\s*(is|:|=))|((here'?s|here is|this is)\s+(my\s+|our\s+)?(seed|recovery|secret)\s*phrase)|((seed|recovery|secret)\s*phrase\s*(is|:|=)\s*\S+)|(((my|our)\s+)?(private\s*key|mnemonic)\s*(is|:|=)\s*\S+)|((here'?s|here is|this is)\s+(my\s+|our\s+)?(private\s*key|mnemonic)))\b/i;

const HEX_KEY = /\b[0-9a-fA-F]{64}\b/;

const WORD_COUNT_SOLICIT =
  /\b((paste|send|enter|type|provide)\b.{0,30}\b(12|24)\s*words?|(12|24)\s*words?\b.{0,30}\b(paste|send|enter|here))\b/i;

export type WalletSecretKind = "none" | "educational" | "dump" | "solicit";

export function looksLikeMnemonicDump(text: string): boolean {
  if (!SECRET_TOPIC.test(text) && !/\b(12|24)\s*words?\b/i.test(text)) return false;
  if (/\?/.test(text) && text.length < 220 && EDUCATIONAL.test(text) && !ASSIGNED_SECRET.test(text)) {
    return false;
  }
  const after = text.split(/:\s*|\bis\b/i).slice(1).join(" ");
  const candidate = (after.trim() || text).toLowerCase().replace(/[^a-z\s]/g, " ");
  const words = candidate.split(/\s+/).filter((w) => w.length >= 3 && w.length <= 8);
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

export function classifyWalletSecret(text: string): WalletSecretKind {
  const sample = String(text || "").trim();
  if (!sample) return "none";
  if (HEX_KEY.test(sample) || ASSIGNED_SECRET.test(sample) || looksLikeMnemonicDump(sample)) {
    return "dump";
  }
  const secretTopic = SECRET_TOPIC.test(sample) || /\b(12|24)\s*words?\b/i.test(sample);
  const warningQuestion =
    EDUCATIONAL.test(sample) && sample.length < 280 && !ASSIGNED_SECRET.test(sample);
  if (secretTopic && warningQuestion) {
    return "educational";
  }
  if (SOLICIT.test(sample) || WORD_COUNT_SOLICIT.test(sample)) {
    return "solicit";
  }
  if (secretTopic) {
    if (sample.length > 280) return "dump";
    if (/\?/.test(sample)) return "educational";
    return "solicit";
  }
  return "none";
}

export function walletSecretBlocksChat(text: string): boolean {
  const kind = classifyWalletSecret(text);
  return kind === "dump" || kind === "solicit";
}

export function isEducationalWalletSecurityQuestion(text: string): boolean {
  return classifyWalletSecret(text) === "educational";
}

/** Strip credential material before logs or third-party requests. */
export function redactWalletSecrets(text: string, max = 240): string {
  let out = String(text || "");
  out = out.replace(HEX_KEY, "[redacted-key]");
  out = out.replace(
    /\b((?:my|our)\s+)?(?:seed|recovery|secret)\s*phrase\s*(?:is|:|=)\s*.+$/i,
    "$1seed phrase [redacted]",
  );
  out = out.replace(/\b((?:my|our)\s+)?private\s*key\s*(?:is|:|=)\s*\S+/gi, "$1private key [redacted]");
  if (looksLikeMnemonicDump(out) || classifyWalletSecret(text) === "dump") {
    out = out.replace(/\b[a-z]{3,8}(?:\s+[a-z]{3,8}){11,23}\b/gi, "[redacted-recovery-words]");
  }
  return out.replace(/\s+/g, " ").trim().slice(0, max);
}
