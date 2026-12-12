import type { AwakeningLesson } from "./types";
import { breakItDown, breakItDownShort } from "./teachPlain";

const OPENING = breakItDown({
  plain: "I am Hera, your guide inside SyNexus, powered by Titan AI.",
  meaning:
    "this app gives you live tools for markets, security checks, wallets boundaries, and community — and I explain every piece in everyday words.",
  why: "crypto feels hard when people hide behind jargon. you should never need a finance degree to understand your screen.",
  tip: "this is CrYpt Academy. specialists under me prepare Markets, Security, Product, and Risk notes. you always hear from me. Welcome to SyNexus. Intelligence Beyond Limits.",
});

const OPENING_ADVANCED =
  "Welcome to SyNexus. I am Hera, powered by Titan AI. Specialists under me prepare markets, security, product, and risk notes. I'll show the live desk, scanner, charts, wallet boundaries, and what is not available yet — in plain language when you want it. Intelligence Beyond Limits.";

export const AWAKENING_LESSONS: readonly AwakeningLesson[] = [
  {
    id: "awakening",
    title: "The Awakening",
    summary: "Hera welcomes you and promises plain-language teaching.",
    academy: true,
    track: "foundation",
    specialist: "product",
    steps: [
      {
        id: "opening",
        title: "Welcome",
        speak: OPENING,
        speakAdvanced: OPENING_ADVANCED,
        caption: "CrYpt Academy — Hera breaks crypto down so anyone can follow.",
      },
    ],
  },
  {
    id: "crypto-basics",
    title: "Crypto basics",
    summary: "Blockchain, coins, and tokens in everyday words.",
    academy: true,
    track: "foundation",
    specialist: "markets",
    steps: [
      {
        id: "ledger",
        title: "The shared notebook",
        speak: breakItDown({
          plain: "a blockchain is a shared notebook of transfers.",
          meaning: "many computers keep the same list, so one person cannot quietly erase a send.",
          why: "that is how crypto proves money moved without calling a bank.",
          tip: "when SyNexus is missing a price or history, the screen says Unavailable. I will not invent a number.",
        }),
        speakAdvanced: breakItDownShort({
          plain: "Shared ledger of transfers.",
          meaning: "",
          why: "",
          tip: "Missing feeds stay Unavailable. No invented prices.",
        }),
        caption: "Blockchain = shared notebook. Missing data stays Unavailable.",
      },
      {
        id: "coin-token",
        title: "Coins and tokens",
        speak: breakItDown({
          plain: "a coin is the native money of a network. a token is an asset that rides on that network.",
          meaning: "the coin usually pays the fee. the token has its own contract address.",
          why: "mixing up networks is one of the easiest ways to lose funds.",
          tip: "match the asset to the network before you send. I never ask for a recovery phrase.",
        }),
        speakAdvanced: "Coin pays network fees. Token rides under a contract. Match network before sending.",
        caption: "Coin = network money. Token = asset on that network.",
      },
      {
        id: "address",
        title: "Your public inbox",
        speak: breakItDown({
          plain: "your public address is like an inbox anyone can send to.",
          meaning: "it is safe to share the address. it is never safe to share the recovery phrase that controls it.",
          why: "scammers pretend to need your secret words to “help” you.",
          tip: "SyNexus does not hold your keys. Secrets stay in your wallet app only.",
        }),
        speakAdvanced: "Public address is shareable. Recovery phrase is never shareable.",
        caption: "Share the address. Never share the recovery phrase.",
      },
    ],
  },
  {
    id: "fees-and-swaps",
    title: "Fees and swaps",
    summary: "Gas, tips, swaps, and slippage without jargon.",
    academy: true,
    track: "foundation",
    specialist: "markets",
    steps: [
      {
        id: "fees",
        title: "Network fees",
        speak: breakItDown({
          plain: "a network fee is a tip you pay so the network will process your transfer.",
          meaning: "people sometimes call that tip gas. busy moments can make tips higher.",
          why: "you can pay a fee even when a transfer fails or goes to the wrong place.",
          tip: "always read the fee in your own wallet before you sign. I will not sign for you.",
        }),
        speakAdvanced: "Network fee = tip to process a transfer. Review it before you sign.",
        caption: "Fees are tips to the network. Read them before signing.",
      },
      {
        id: "swaps",
        title: "Swaps in plain words",
        speak: breakItDown({
          plain: "a swap trades one crypto for another.",
          meaning: "on a DEX your wallet signs. on a CEX a company holds the balance until you withdraw.",
          why: "different doors, different risks — contract risk versus company custody risk.",
          tip: "CrYpt Academy never places a swap. Thin liquidity and slippage can make a fill worse than the number you glanced at.",
        }),
        speakAdvanced: "Swap = trade one asset for another. Lessons never place the trade.",
        caption: "Swaps change one asset for another. Lessons do not place them.",
      },
    ],
  },
  {
    id: "defi-plain",
    title: "DeFi in plain words",
    summary: "Staking, yield, and smart contracts without hype.",
    academy: true,
    track: "foundation",
    specialist: "markets",
    steps: [
      {
        id: "contracts",
        title: "Smart contracts",
        speak: breakItDown({
          plain: "a smart contract is a little program on a blockchain that follows written rules.",
          meaning: "it can hold tokens or run a swap without a human clerk sitting in a booth.",
          why: "if the program is buggy or malicious, people who sign can get hurt.",
          tip: "scan unfamiliar contracts with SyNScan. A clear scan is still not a safety promise.",
        }),
        speakAdvanced: "Smart contract = on-chain program. Scan first. Clear ≠ safe.",
        caption: "Smart contracts are programs. Scan before you trust.",
      },
      {
        id: "yield",
        title: "Yield and staking talk",
        speak: breakItDown({
          plain: "staking and yield tools try to earn rewards by locking or lending assets in code.",
          meaning: "a big APY number is advertising, not a paycheck guarantee.",
          why: "rewards can end, contracts can fail, and exits can freeze when markets stress.",
          tip: "I will not promise yield. SyNexus lessons will not move funds into DeFi for you.",
        }),
        speakAdvanced: "Yield and staking can lose money. No APY promise. Lessons move no funds.",
        caption: "High APY is not a promise. Lessons never deposit for you.",
      },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    summary: "Your SyNexus home desk, explained simply.",
    academy: true,
    track: "tools",
    specialist: "product",
    steps: [
      {
        id: "home",
        title: "Home desk",
        route: "/",
        highlight: ".syn-hero",
        speak: breakItDown({
          plain: "this screen is your desk.",
          meaning: "the headline and live panels are the real SyNexus home, not a fake demo board.",
          why: "you should trust what you can see from live feeds, not from invented numbers.",
          tip: "I can point at what is on screen. I do not invent prices.",
        }),
        speakAdvanced: "Home desk. Live panels only. I will not invent a price.",
        caption: "Your desk shows live SyNexus panels only.",
      },
      {
        id: "coins",
        title: "Open a coin",
        route: "/",
        highlight: ".token-list, .token-card",
        speak: breakItDown({
          plain: "pick a coin from the live list to open its page.",
          meaning: "market cap, liquidity, volume, and price appear only when the feed sent them.",
          why: "blank or Unavailable is honest. a made-up number would be dangerous.",
          tip: "watchlists and alerts use the same live records.",
        }),
        speakAdvanced: "Open a listed coin. Missing market fields stay Unavailable.",
        caption: "Coin pages use the live feed. Missing fields stay Unavailable.",
      },
    ],
  },
  {
    id: "synscan",
    title: "SyNScan",
    summary: "How to scan a token like using a flashlight.",
    academy: true,
    track: "tools",
    specialist: "security",
    steps: [
      {
        id: "open-scan",
        title: "Open SyNScan",
        route: "/#synscan",
        highlight: "#synscan",
        speak: breakItDown({
          plain: "SyNScan is a flashlight for a token.",
          meaning: "paste a name, symbol, or contract address, then press Scan Token to read live risk rows.",
          why: "a bright flashlight still cannot promise the dark road is safe.",
          tip: "if holder data, honeypot status, or a developer wallet is missing, the panel says Unavailable.",
        }),
        speakAdvanced:
          "SyNScan accepts a name, symbol, or contract. A clear result is not a safety guarantee. Missing feeds stay Unavailable.",
        caption: "Paste a contract, scan, and read only what the feed returned.",
      },
      {
        id: "read-scan",
        title: "Read the result",
        route: "/#synscan",
        highlight: ".synscan-facts, #synscan",
        speak: breakItDown({
          plain: "after a scan, read only the rows that came back.",
          meaning: "liquidity, ownership, holder concentration, and risk band matter when the feed provided them.",
          why: "thin liquidity and a supply held by a few wallets are warning signs.",
          tip: "a finished scan is not proof a token is safe.",
        }),
        speakAdvanced:
          "Read the returned rows only. Unavailable means that feed is missing. A scan is not a safety guarantee.",
        caption: "A finished scan is not proof a token is safe.",
      },
    ],
  },
  {
    id: "charts",
    title: "Charts",
    summary: "Candles explained like a tiny weather report.",
    academy: true,
    track: "tools",
    specialist: "markets",
    steps: [
      {
        id: "chart",
        title: "Candles",
        route: "/markets",
        highlight: ".titan-chart-shell, .markets-page",
        speak: breakItDown({
          plain: "each candle is a tiny weather report for one time box.",
          meaning: "green usually closed higher than it opened. red usually closed lower. timeframes run from one minute to one week.",
          why: "you can see movement without drowning in every tiny tick.",
          tip: "volume appears only when the feed sent it. I will not draw candles without history.",
        }),
        speakAdvanced:
          "Green up, red down. Timeframes from one minute to one week. No candle is drawn without history.",
        caption: "Candles = tiny price weather reports from live history.",
      },
      {
        id: "chart-read",
        title: "Read a candle",
        route: "/markets",
        highlight: ".titan-chart-shell, .markets-page",
        speak: breakItDown({
          plain: "the body is the open and the close. the wicks are the high and the low.",
          meaning: "zoom and scroll to explore. fullscreen lives on the coin page when history exists.",
          why: "reading structure beats guessing from a single screenshot on social media.",
          tip: "I will not invent candles for a coin with no contract history.",
        }),
        speakAdvanced: "Body is open to close. Wicks are high and low. No invented candles.",
        caption: "Body = open/close. Wicks = high/low.",
      },
    ],
  },
  {
    id: "wallet",
    title: "Wallet",
    summary: "Keys, sends, and receives — simulation only.",
    academy: true,
    track: "safety",
    specialist: "security",
    steps: [
      {
        id: "connect",
        title: "Your wallet",
        route: "/wallet",
        highlight: "main, .page",
        speak: breakItDown({
          plain: "a wallet app holds the keys that prove an address is yours.",
          meaning: "connecting can show a public address. SyNexus does not keep your recovery phrase.",
          why: "if someone else has the phrase, they can empty the wallet.",
          tip: "this lesson is a simulation. nothing moves funds. I will never ask for a seed or private key.",
        }),
        speakAdvanced:
          "Simulation only. No seed phrase. No private key. No funds move. You sign in your own wallet.",
        caption: "Simulation. No funds move. Never share a recovery phrase.",
        simulation: true,
      },
      {
        id: "send-rules",
        title: "Send and receive",
        route: "/wallet",
        highlight: "main, .page",
        speak: breakItDown({
          plain: "to receive, share your public address on the right network. to send, check the address like a phone number.",
          meaning: "same asset on the wrong network is a common loss. review the fee before you sign.",
          why: "draining scams beg for your phrase or a confusing approval.",
          tip: "this lesson does not submit a transaction.",
        }),
        speakAdvanced:
          "Simulation. Match the network, check the fee, verify the address. No phrase. No approval. No transaction.",
        caption: "Simulation. No transaction is sent.",
        simulation: true,
      },
    ],
  },
  {
    id: "scam-awareness",
    title: "Scam awareness",
    summary: "How thieves talk — and how you shut the door.",
    academy: true,
    track: "safety",
    specialist: "security",
    steps: [
      {
        id: "phrases",
        title: "Never share keys",
        speak: breakItDown({
          plain: "anyone who asks for your recovery phrase, private key, or remote control of your wallet is a thief.",
          meaning: "real support does not need those secrets. I will never ask for them.",
          why: "one pasted phrase can empty everything.",
          tip: "close the chat. do not paste secrets. keep wallet software away from strangers.",
        }),
        speakAdvanced: "No recovery phrase. No private key. No remote wallet control. Close the request.",
        caption: "Hera and SyNexus never ask for recovery phrases or private keys.",
      },
      {
        id: "approvals",
        title: "Approvals and links",
        speak: breakItDown({
          plain: "urgent links and surprise approvals are classic traps.",
          meaning: "a bad approval can let a contract pull tokens later without asking again.",
          why: "fear and hurry make people skip reading.",
          tip: "slow down, check the site address, refuse what you do not understand, and use SyNScan. Clear still ≠ safe.",
        }),
        speakAdvanced:
          "Refuse surprise approvals. Verify links. Scan contracts. A clear scan is not a guarantee.",
        caption: "Urgent links and surprise approvals are common loss paths.",
      },
    ],
  },
  {
    id: "security",
    title: "Account and security",
    summary: "Your SyNexus account controls stay yours.",
    academy: true,
    track: "safety",
    specialist: "security",
    steps: [
      {
        id: "security",
        title: "Security",
        route: "/security",
        highlight: "main",
        speak: breakItDown({
          plain: "account security settings live on this page.",
          meaning: "verification and protections already built into SyNexus stay under your control.",
          why: "an assistant who could change your security for you would be a new risk.",
          tip: "I cannot change those settings. voice stays off until you allow the microphone. closing the lesson stops my speech.",
        }),
        speakAdvanced:
          "Security settings stay yours. I cannot change them. Microphone stays off until you allow it.",
        caption: "Hera cannot change your security settings.",
      },
    ],
  },
  {
    id: "membership",
    title: "Membership",
    summary: "Plans explained without unlocking them.",
    academy: true,
    track: "foundation",
    specialist: "product",
    steps: [
      {
        id: "plans",
        title: "Plans",
        route: "/pricing",
        highlight: "main",
        speak: breakItDown({
          plain: "Pricing describes Next Level, Pantheon, and the complimentary trial.",
          meaning: "I can preview what a tier includes in simple words.",
          why: "you should never think a lesson secretly upgraded you.",
          tip: "I cannot grant Pantheon or any paid access from CrYpt Academy.",
        }),
        speakAdvanced: "Pricing explains tiers. A lesson cannot unlock Pantheon.",
        caption: "Membership preview only. Access is not granted here.",
      },
    ],
  },
  {
    id: "community",
    title: "The Wire and the Forge",
    summary: "Social and creative doors, membership respected.",
    academy: true,
    track: "tools",
    specialist: "product",
    steps: [
      {
        id: "wire",
        title: "Community",
        route: "/",
        highlight: ".home-rail",
        speak: breakItDown({
          plain: "the Wire is the social feed. the Forge is the creative studio.",
          meaning: "use the destinations under the hero when your membership already allows them.",
          why: "community tools should not pretend to unlock themselves.",
          tip: "I will not unlock Pantheon from this lesson.",
        }),
        speakAdvanced: "Wire and Forge stay behind the existing membership gate. I will not unlock them.",
        caption: "Social tools stay behind the existing membership gate.",
      },
    ],
  },
  {
    id: "trading",
    title: "Trading",
    summary: "Honest risk language before any live control.",
    academy: true,
    track: "trading",
    specialist: "risk",
    steps: [
      {
        id: "trade-risk",
        title: "Trading risk",
        route: "/trade",
        highlight: "main",
        speak: breakItDown({
          plain: "trading crypto can lose money.",
          meaning: "nobody honest can promise profits, win rates, or returns.",
          why: "hype skips size, fees, and the chance you are wrong.",
          tip: "use only the trade screen that is actually enabled. there is no separate emergency-stop bot in this build.",
        }),
        speakAdvanced: "Trading can lose money. No profit promise. No emergency-stop bot in this build.",
        caption: "No profit promise. Only implemented trade controls.",
      },
    ],
  },
  {
    id: "practice-desk",
    title: "Practice desk",
    summary: "Rehearse size and fees with zero real money.",
    academy: true,
    track: "trading",
    specialist: "risk",
    steps: [
      {
        id: "paper-rules",
        title: "Simulation only",
        speak: breakItDown({
          plain: "the practice desk is rehearsal.",
          meaning: "we talk through size, fees, and confirmation with no funded balance and no venue order.",
          why: "calm practice beats rushed first signatures.",
          tip: "nothing here can move money. live controls stay on the real trade screen when it is enabled.",
        }),
        speakAdvanced:
          "Practice desk is simulation only. No funded balance. No venue order. No funds move.",
        caption: "Simulation. No funds move. No venue order is placed.",
        simulation: true,
      },
      {
        id: "size-check",
        title: "Size and fees",
        speak: breakItDown({
          plain: "before a real signature you would check size, network fee, and asset-to-network match.",
          meaning: "on this desk those checks stay spoken only.",
          why: "saying the steps out loud builds the habit.",
          tip: "I will not place, stage, or copy a live order from this lesson.",
        }),
        speakAdvanced: "Simulation. Review size and fees in words only. No live order.",
        caption: "Practice checks stay spoken. No order is submitted.",
        simulation: true,
      },
    ],
  },
  {
    id: "copy-trading",
    title: "Meet Alexis under Hera",
    summary: "Hera introduces Alexis, the Titan AI trading agent included with Pantheon.",
    academy: true,
    track: "trading",
    specialist: "risk",
    steps: [
      {
        id: "hera-introduces",
        title: "Hera introduces Alexis",
        speak: breakItDown({
          plain: "I am Hera. Alexis is our Titan AI trading agent who works beside me.",
          meaning: "she helps Pantheon members with paper trading, approvals, risk limits, and copy-trader selection.",
          why: "you keep control of your wallet. We never ask for seed phrases or private keys.",
          tip: "open the Alexis Trading Center after this lesson.",
        }),
        speakAdvanced:
          "Alexis is included with The Pantheon. Live automated trading stays gated off until security and wallet execution are verified.",
        caption: "Hera leads. Alexis trades under Titan AI rules.",
        route: "/alexis",
      },
      {
        id: "how-to-use",
        title: "How to use Alexis",
        speak: breakItDown({
          plain: "set a budget, max loss, stop-loss, and take-profit, then choose paper or approval mode.",
          meaning: "Start, Pause, and Emergency Stop control your own session — not anyone else’s.",
          why: "every trade is risk-screened first, and owner trading stays isolated from member accounts.",
          tip: "use SyNScan before you trust a mint, then let Alexis screen it again.",
        }),
        speakAdvanced:
          "Member sessions are independent. Automated live fills remain disabled until ALEXIS_LIVE_TRADING_ENABLED is explicitly verified.",
        caption: "Budgets, limits, copy wallets, and risk screens.",
        route: "/alexis",
      },
      {
        id: "gateway-setup",
        title: "Hera guides the Trading Gateway",
        speak: breakItDown({
          plain: "I walk you through connecting your wallet, setting spending limits, and authorizing Alexis.",
          meaning: "connecting a wallet is not the same as allowing trades — you must authorize limited permissions.",
          why: "the Titan AI Trading Gateway compares venues like Jupiter and keeps live trading off until security checks pass.",
          tip: "practice with simulation first. Blockchain and exchange fees still apply on real trades.",
        }),
        speakAdvanced:
          "Gateway adapters discover official APIs. Owner approval is required before live integration changes. No seed phrases. Pantheon includes this with no separate bot fee.",
        caption: "Hera-guided setup · simulate-first · Pantheon included.",
        route: "/trading-gateway",
      },
    ],
  },
];

export const ACADEMY_TRACKS: { id: AwakeningLesson["track"]; title: string; blurb: string }[] = [
  {
    id: "foundation",
    title: "Foundation",
    blurb: "Everyday words for crypto, fees, DeFi, and membership.",
  },
  { id: "tools", title: "SyNexus tools", blurb: "Desk, SyNScan, charts, Wire, and Forge — shown live." },
  { id: "safety", title: "Safety", blurb: "Wallets, scams, and account controls in plain language." },
  { id: "trading", title: "Trading literacy", blurb: "Honest risk, Trading Gateway, and Alexis under Hera." },
];

export const FIRST_RUN_PLAYLIST = [
  "awakening",
  "crypto-basics",
  "fees-and-swaps",
  "defi-plain",
  "dashboard",
  "synscan",
  "charts",
  "wallet",
  "scam-awareness",
  "security",
  "membership",
  "community",
  "trading",
  "practice-desk",
] as const;

export function lessonById(id: string): AwakeningLesson | undefined {
  return AWAKENING_LESSONS.find((lesson) => lesson.id === id);
}

export function spokenLine(
  step: AwakeningLesson["steps"][number],
  level: "beginner" | "intermediate" | "advanced",
  name: string | null,
): string {
  // Beginner and intermediate keep the full plain breakdown so anyone can follow.
  const base = level === "advanced" && step.speakAdvanced ? step.speakAdvanced : step.speak;
  if (!name || step.id !== "opening") return base;
  return `${name}. ${base}`;
}
