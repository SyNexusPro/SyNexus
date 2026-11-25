/**
 * Hera Shield — server-side Wire moderation + advisory crypto risk signals.
 * No paid vision/moderation vendors. Transparent assessments; never a safety guarantee.
 */

export type ShieldVerdict = "allow" | "block" | "review";

export type ShieldFinding = {
  code: string;
  severity: "low" | "medium" | "high" | "critical";
  detail: string;
};

export type ShieldScanResult = {
  verdict: ShieldVerdict;
  score: number;
  findings: ShieldFinding[];
  advisoryOnly: true;
  safetyClearance: false;
  scannedAt: string;
};

const ADULT =
  /\b(porn|pornhub|onlyfans|xxx|nsfw|nude|nudes|naked|sex\s*cam|escort|adult\s*video|hentai|gore)\b/i;
const PHISH =
  /\b(seed\s*phrase|recovery\s*phrase|private\s*key|connect\s*wallet\s*to\s*claim|airdrop\s*connect|validate\s*wallet|sync\s*wallet|double\s*your\s*(sol|eth|btc)|free\s*mint\s*connect)\b/i;
const IMPERSONATE =
  /\b(official\s*support|sy\s*nexus\s*admin|hera\s*support|telegram\s*admin\s*here|dm\s*me\s*for\s*support)\b/i;
const SPAM_PROMO =
  /\b(guaranteed\s*profit|1000x|risk[- ]free|pump\s*group|signal\s*vip|join\s*my\s*telegram\s*for\s*signals)\b/i;
const OFF_TOPIC_AD =
  /\b(buy\s*followers|crypto\s*casino|sports\s*betting|roulette|slots\s*bonus|weight\s*loss\s*pills)\b/i;
const SHORTENER = /https?:\/\/(?:bit\.ly|t\.co|tinyurl\.com|goo\.gl|rb\.gy|cutt\.ly|is\.gd)\//i;
const URL_RE = /https?:\/\/[^\s<>"']+/gi;
const SOL_MINT = /\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/g;
const TOPIC =
  /\b(crypto|bitcoin|btc|ethereum|eth|solana|sol|blockchain|defi|nft|token|coin|web3|finance|market|fed|inflation|ai|tech|technology|war|election|geopolitics|sec|etf|liquidity|rug|mint|wallet)\b/i;

const BLOCK_CODES = new Set([
  "adult_content",
  "phishing",
  "wallet_secret_harvest",
  "impersonation",
  "off_topic_ad",
]);

export function extractUrls(text: string): string[] {
  return Array.from(text.matchAll(URL_RE)).map((m) => m[0]).slice(0, 20);
}

export function extractSolanaCandidates(text: string): string[] {
  return Array.from(new Set(Array.from(text.matchAll(SOL_MINT)).map((m) => m[0]))).slice(0, 5);
}

export function scanWireContent(input: {
  body: string;
  hasMedia?: boolean;
  mediaKind?: string | null;
}): ShieldScanResult {
  const body = input.body ?? "";
  const findings: ShieldFinding[] = [];
  let score = 0;

  if (ADULT.test(body)) {
    findings.push({
      code: "adult_content",
      severity: "critical",
      detail: "Adult / explicit content is blocked on The Wire.",
    });
    score += 90;
  }
  if (PHISH.test(body)) {
    findings.push({
      code: "phishing",
      severity: "critical",
      detail: "Possible phishing or wallet-secret harvest language.",
    });
    score += 95;
  }
  if (/\b(seed|recovery|secret)\s*phrase|private\s*key/i.test(body)) {
    findings.push({
      code: "wallet_secret_harvest",
      severity: "critical",
      detail: "Posts cannot ask for or share wallet secrets.",
    });
    score += 95;
  }
  if (IMPERSONATE.test(body)) {
    findings.push({
      code: "impersonation",
      severity: "high",
      detail: "Possible staff / support impersonation.",
    });
    score += 55;
  }
  if (SPAM_PROMO.test(body)) {
    findings.push({
      code: "fraud_promo",
      severity: "high",
      detail: "Fraudulent or manipulative promotion language.",
    });
    score += 45;
  }
  if (OFF_TOPIC_AD.test(body)) {
    findings.push({
      code: "off_topic_ad",
      severity: "high",
      detail: "Unrelated advertisement or gambling-style promo.",
    });
    score += 70;
  }

  const urls = extractUrls(body);
  for (const url of urls) {
    if (SHORTENER.test(url)) {
      findings.push({
        code: "shortened_link",
        severity: "medium",
        detail: `Shortened link requires caution: ${url.slice(0, 64)}`,
      });
      score += 20;
    }
    if (/porn|xxx|onlyfans|adult/i.test(url)) {
      findings.push({
        code: "adult_content",
        severity: "critical",
        detail: "Adult link blocked.",
      });
      score += 90;
    }
  }

  if (body.trim().length >= 40 && !TOPIC.test(body) && urls.length > 0) {
    findings.push({
      code: "off_topic_link",
      severity: "medium",
      detail: "Link post lacks clear crypto / tech / finance / world-event context.",
    });
    score += 25;
  }

  if (input.hasMedia && input.mediaKind === "image") {
    findings.push({
      code: "media_unscanned",
      severity: "low",
      detail:
        "Image content is not scanned by a paid vision API. Report abuse if needed. (Owner approval required for paid scanners.)",
    });
  }

  const hasBlock = findings.some((f) => BLOCK_CODES.has(f.code) || f.severity === "critical");
  const verdict: ShieldVerdict = hasBlock || score >= 80 ? "block" : score >= 40 ? "review" : "allow";

  return {
    verdict,
    score: Math.min(100, score),
    findings,
    advisoryOnly: true,
    safetyClearance: false,
    scannedAt: new Date().toISOString(),
  };
}

export type ProjectRiskCard = {
  mint: string;
  advisoryOnly: true;
  safetyClearance: false;
  scamVerdict: null;
  riskBand: string;
  summary: string;
  warnings: string[];
  unmeasured: string[];
};

export function projectRiskFromIntel(input: {
  mint: string;
  riskBand: string;
  summary: string;
  warnings: { detail: string }[];
  unmeasured: string[];
}): ProjectRiskCard {
  return {
    mint: input.mint,
    advisoryOnly: true,
    safetyClearance: false,
    scamVerdict: null,
    riskBand: input.riskBand,
    summary: input.summary,
    warnings: input.warnings.map((w) => w.detail).slice(0, 8),
    unmeasured: input.unmeasured.slice(0, 8),
  };
}
