/**
 * Hera's full product walkthrough — opt-in, spoken + visual.
 * Roughly ten minutes at a calm speaking pace.
 */

export type HeraWalkVisual =
  | "arrival"
  | "map"
  | "scanChart"
  | "risk"
  | "heraTalk"
  | "markets"
  | "wallet"
  | "security"
  | "membership"
  | "community"
  | "automation"
  | "close";

export type HeraWalkScene = {
  id: string;
  title: string;
  caption: string;
  visual: HeraWalkVisual;
  /** Spoken line — keep speakable, no markdown. */
  speak: string;
};

export const HERA_WALKTHROUGH_SCENES: readonly HeraWalkScene[] = [
  {
    id: "hello",
    title: "Welcome",
    caption: "Your guide to everything SyNexus can do.",
    visual: "arrival",
    speak:
      "Hey. I'm Hera. For the next few minutes I'll walk you through SyNexus end to end — what it is, what it protects you from, and how to use it without getting lost. You can pause or skip anytime. Let's start with the big picture.",
  },
  {
    id: "synopsis",
    title: "The synopsis",
    caption: "One home base for crypto clarity.",
    visual: "map",
    speak:
      "SyNexus is your home base for crypto. We never hold your money. You stay in your own wallet, and you always approve trades yourself. What we give you is intelligence: clear reads on coins, live market context, security checks, and me — so you can ask anything in plain English. Think of it as a cockpit. Scan, listen, watch, and decide — without drowning in noise.",
  },
  {
    id: "scan",
    title: "Scan before you buy",
    caption: "Paste a name or mint. Get a plain call.",
    visual: "scanChart",
    speak:
      "First tool: Scan. Paste a coin name like BONK, or the long mint address from a chart. You'll get a plain answer — don't buy, wait, or looks okay — backed by live liquidity, volume, and risk signals. If a number isn't live, I'll say so. Never invent. That habit alone saves people from chasing empty charts.",
  },
  {
    id: "risk",
    title: "Risk, not hype",
    caption: "Upside and failure modes, side by side.",
    visual: "risk",
    speak:
      "Every shiny chart has a failure mode. Thin liquidity. Fake volume. Unverified authorities. Missing holder data. SyNexus weighs both sides. Ratings stay honest: low, elevated, high, critical, or insufficient data. I will not call something a scam from one signal, and I will not sugarcoat a bad setup just to sound bullish. Capital preservation comes first.",
  },
  {
    id: "hera",
    title: "Talk to me",
    caption: "Say Hera. Ask anything.",
    visual: "heraTalk",
    speak:
      "I'm always here. Turn on Listen, then say Hera — or just open me from the app. Ask about a coin, a scam pattern, a strategy, or something totally outside crypto. I can look up live prices, prior research, and your paper-trading lessons when they matter. Same Hera on phone and computer. One conversation, one mind.",
  },
  {
    id: "markets",
    title: "Live markets",
    caption: "Movers, launches, and what's actually moving.",
    visual: "markets",
    speak:
      "Markets move fast. SyNexus pulls live movers, launch watches, and public pool data from the feeds that respond — DexScreener, GeckoTerminal, pump-dot-fun bonding curves when they're forming. If a chain or coin isn't in the snapshot, I'll say the feed didn't return it. No invented rankings. No fake social posts. Just what we can verify right now.",
  },
  {
    id: "wallet",
    title: "Your wallet stays yours",
    caption: "Connect for insight. Approve every move.",
    visual: "wallet",
    speak:
      "You can connect an external wallet for read-only insight — public holdings and habits. We never ask for seed phrases or private keys. When you trade, the signature happens in your wallet app. That boundary is the product: intelligence here, custody with you. If someone asking for keys claims to be SyNexus, it's a lie. Hang up.",
  },
  {
    id: "security",
    title: "Security layer",
    caption: "Sentinels watching the edges.",
    visual: "security",
    speak:
      "Security isn't a slogan here. Sentinel lanes watch momentum, whales, patterns, and wallet hygiene. You'll see alerts when something looks off — not after you've already clicked. Still: every security read is advisory. No system can guarantee a token is safe. My job is to surface the red flags early enough that you can walk away.",
  },
  {
    id: "membership",
    title: "Membership that pays for itself",
    caption: "Pro tools when you're ready. No tricks.",
    visual: "membership",
    speak:
      "You can explore without an account. Sign in when you want watchlists, unlimited scans, and membership perks. Pricing is on the Pricing page — no surprise custody fees, because we don't custody. Pantheon unlocks the social layer when you want community. Upgrade only when the tools earn their keep. Saving money is part of the design.",
  },
  {
    id: "community",
    title: "The Wire",
    caption: "Community with a safety net.",
    visual: "community",
    speak:
      "The Wire is our community layer — posts, stories, markets talk, and live desks. Shielding and scam screening sit underneath so you're not alone in a dark room of strangers. It's optional. Use it when you want signal from people, not just charts. Ignore it when you want quiet focus.",
  },
  {
    id: "automation",
    title: "Paper practice, real discipline",
    caption: "Learn without lighting real capital on fire.",
    visual: "automation",
    speak:
      "There's also paper practice — a charge I watch over named Alexus. She trades on paper so you can learn patterns without risking funds. I guide and correct. I cannot unpause live risk or move money for you. That's intentional. Automation should teach discipline, not gamble with your life savings.",
  },
  {
    id: "close",
    title: "You're ready",
    caption: "Scan. Ask. Decide. I'm here.",
    visual: "close",
    speak:
      "That's SyNexus. Scan before you buy. Ask me when you need a second mind. Keep your keys. Watch risk harder than hype. When you're ready, paste a coin — or just say my name. I'll be here.",
  },
];

export const HERA_WALKTHROUGH_EVENT = "synexus-hera-walkthrough";
export const HERA_WALKTHROUGH_INVITE_KEY = "synexus_hera_walkthrough_invite";
export const HERA_WALKTHROUGH_DONE_KEY = "synexus_hera_walkthrough_done";
