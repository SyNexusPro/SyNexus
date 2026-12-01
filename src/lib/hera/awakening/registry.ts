import type { AwakeningLesson } from "./types";

const OPENING =
  "Welcome to SyNexus. I am Hera, your personal artificial intelligence, powered by Titan AI. " +
  "You've entered a new generation of crypto intelligence. SyNexus was designed to give you the tools, knowledge, and intelligence to navigate the digital asset world with greater confidence. " +
  "From discovering emerging opportunities and analyzing market movements to identifying potential threats, managing your digital assets, and connecting with an entire community, I'll be here to guide you. " +
  "Whether you're completely new to cryptocurrency or an experienced trader, I'll help you understand and operate every part of this ecosystem. " +
  "You're not navigating this world alone anymore. " +
  "Welcome to SyNexus. Intelligence Beyond Limits.";

export const AWAKENING_LESSONS: readonly AwakeningLesson[] = [
  {
    id: "awakening",
    title: "The Awakening",
    summary: "Hera's first introduction after your account is verified.",
    academy: true,
    steps: [
      {
        id: "opening",
        title: "Welcome",
        speak: OPENING,
        speakAdvanced: "Welcome to SyNexus. I am Hera, powered by Titan AI. I'll show you the live desk, the scanner, charts, wallet boundaries, and what is not available yet. Intelligence Beyond Limits.",
        caption: "Welcome to SyNexus. Intelligence Beyond Limits.",
      },
    ],
  },
  {
    id: "dashboard",
    title: "Dashboard",
    summary: "How the home desk is organized.",
    academy: true,
    steps: [
      {
        id: "home",
        title: "Home desk",
        route: "/",
        highlight: ".syn-hero",
        speak:
          "This is your desk. The headline and live panels are the real SyNexus home. I can point at what is on screen. I do not invent prices.",
        speakAdvanced: "Home desk. Live panels only. I will not invent a price.",
        caption: "The dashboard is the live SyNexus home.",
      },
      {
        id: "coins",
        title: "Open a coin",
        route: "/",
        highlight: ".token-list, .token-card",
        speak:
          "Choose a coin from the live list to open its page. Market cap, liquidity, volume, and price stay blank or say Unavailable when the feed did not send them. A watchlist and alerts use the same live records.",
        speakAdvanced: "Open a listed coin. Missing market fields stay Unavailable.",
        caption: "Coin pages use the live feed. Missing fields stay Unavailable.",
      },
    ],
  },
  {
    id: "synscan",
    title: "SyNScan",
    summary: "How to scan a token and read a risk result.",
    academy: true,
    steps: [
      {
        id: "open-scan",
        title: "Open SyNScan",
        route: "/#synscan",
        highlight: "#synscan",
        speak:
          "SyNScan is the scanner. Paste a token name, symbol, or contract address, then press Scan Token. The result uses the live security read. A passing scan does not mean a token is safe. If holder data, honeypot status, or a developer wallet is missing, the panel says Unavailable.",
        speakAdvanced: "SyNScan accepts a name, symbol, or contract. A clear result is not a safety guarantee. Missing feeds stay Unavailable.",
        caption: "Paste a contract, scan, and read only the data the feed returned.",
      },
      {
        id: "read-scan",
        title: "Read the result",
        route: "/#synscan",
        highlight: ".synscan-facts, #synscan",
        speak:
          "After a scan, read only the rows that came back: liquidity, ownership, holder concentration, and the risk band when the feed provided them. Thin liquidity and a concentrated supply are warning signs. A honeypot or developer-wallet row says Unavailable when that feed is missing. A completed scan is not a promise the token is safe.",
        speakAdvanced: "Read the returned rows only. Unavailable means that feed is missing. A scan is not a safety guarantee.",
        caption: "A finished scan is not proof a token is safe.",
      },
    ],
  },
  {
    id: "charts",
    title: "Charts",
    summary: "How candlesticks and coin pages work.",
    academy: true,
    steps: [
      {
        id: "chart",
        title: "Candles",
        route: "/markets",
        highlight: ".titan-chart-shell, .markets-page",
        speak:
          "Green candles closed higher than they opened. Red candles closed lower. The timeframes are one minute through one week. Volume appears only when the feed sent it. Open any listed coin to see its own chart. I will not draw a chart when history is unavailable.",
        speakAdvanced: "Green up, red down. Timeframes from one minute to one week. No candle is drawn without history.",
        caption: "Charts use live history. Missing history stays blank.",
      },
      {
        id: "chart-read",
        title: "Read a candle",
        route: "/markets",
        highlight: ".titan-chart-shell, .markets-page",
        speak:
          "A candle's body is the open and the close. The wicks are the high and the low for that timeframe. Zoom and scroll the chart. Fullscreen is on the coin page when a history feed exists. I will not invent candles for a catalog coin that has no contract history.",
        speakAdvanced: "Body is open to close. Wicks are high and low. No invented candles.",
        caption: "Candles show open, close, high, and low for the selected timeframe.",
      },
    ],
  },
  {
    id: "wallet",
    title: "Wallet",
    summary: "Connect, receive, and the rule about keys.",
    academy: true,
    steps: [
      {
        id: "connect",
        title: "Your wallet",
        route: "/wallet",
        highlight: "main, .page",
        speak:
          "This is a simulation of the wallet lesson. SyNexus does not hold your keys and I will never ask for a recovery phrase or private key. Connecting a supported wallet shows a public address. Sending and receiving happen in your wallet, on the network you select, and you pay the network fee. Check the recipient address before you sign. Nothing in this lesson moves funds.",
        speakAdvanced: "Simulation only. No seed phrase. No private key. No funds move. You sign in your own wallet.",
        caption: "Simulation. No funds move. Never share a recovery phrase.",
        simulation: true,
      },
      {
        id: "send-rules",
        title: "Send and receive",
        route: "/wallet",
        highlight: "main, .page",
        speak:
          "To receive, copy your public address and confirm the network. To send, choose the same network the asset lives on, review the fee, and verify the recipient address character by character. A wallet-draining scam asks for your recovery phrase or a token approval you do not understand. I will never ask for either, and this lesson does not submit a transaction.",
        speakAdvanced: "Simulation. Match the network, check the fee, verify the address. No phrase. No approval. No transaction.",
        caption: "Simulation. No transaction is sent.",
        simulation: true,
      },
    ],
  },
  {
    id: "security",
    title: "Account and security",
    summary: "Profile, verification, and voice permission.",
    academy: true,
    steps: [
      {
        id: "security",
        title: "Security",
        route: "/security",
        highlight: "main",
        speak:
          "Account security lives here: verification and the protections already built into SyNexus. I cannot change those settings for you. Voice stays off until you allow the microphone. Closing this lesson stops my speech.",
        speakAdvanced: "Security settings stay yours. I cannot change them. Microphone stays off until you allow it.",
        caption: "Hera cannot change your security settings.",
      },
    ],
  },
  {
    id: "membership",
    title: "Membership",
    summary: "Where plans are explained without unlocking them.",
    academy: true,
    steps: [
      {
        id: "plans",
        title: "Plans",
        route: "/pricing",
        highlight: "main",
        speak:
          "Next Level, Pantheon, and the complimentary trial are described on Pricing. I can preview what a tier includes. I cannot grant Pantheon or any paid access from a lesson.",
        speakAdvanced: "Pricing explains tiers. A lesson cannot unlock Pantheon.",
        caption: "Membership preview only. Access is not granted here.",
      },
    ],
  },
  {
    id: "community",
    title: "The Wire and the Forge",
    summary: "Social features that respect membership.",
    academy: true,
    steps: [
      {
        id: "wire",
        title: "Community",
        route: "/",
        highlight: ".home-rail",
        speak:
          "The Wire is the social feed and the Forge is the creative studio. Use the destinations under the hero. Enter the SyNexus only if your membership already allows it. I will not unlock Pantheon from this lesson.",
        speakAdvanced: "Wire and Forge stay behind the existing membership gate. I will not unlock them.",
        caption: "Social tools stay behind the existing membership gate.",
      },
    ],
  },
  {
    id: "trading",
    title: "Trading",
    summary: "Only the trading controls that exist, plus the risk.",
    academy: true,
    steps: [
      {
        id: "trade-risk",
        title: "Trading risk",
        route: "/trade",
        highlight: "main",
        speak:
          "Cryptocurrency trading can lose money. I never promise profits, win rates, or returns. Use only the trade screen that is actually enabled in this app. Position size and fees are yours to check before you sign. There is no separate emergency-stop bot in this build.",
        speakAdvanced: "Trading can lose money. No profit promise. No emergency-stop bot in this build.",
        caption: "No profit promise. Only implemented trade controls.",
      },
    ],
  },
  {
    id: "copy-trading",
    title: "Copy trading and Alexis",
    summary: "These controls are not in the app.",
    academy: true,
    steps: [
      {
        id: "not-available",
        title: "Not available",
        speak:
          "Copy trading and Alexis are not implemented in SyNexus. I will not demonstrate a fake trading bot or a fake win rate.",
        caption: "Copy trading and Alexis are not available.",
        unavailable: "Copy trading and Alexis are not implemented.",
      },
    ],
  },
];

export const FIRST_RUN_PLAYLIST = [
  "awakening",
  "dashboard",
  "synscan",
  "charts",
  "wallet",
  "security",
  "membership",
  "community",
  "trading",
] as const;

export function lessonById(id: string): AwakeningLesson | undefined {
  return AWAKENING_LESSONS.find((lesson) => lesson.id === id);
}

export function spokenLine(step: AwakeningLesson["steps"][number], level: "beginner" | "intermediate" | "advanced", name: string | null): string {
  const base = level === "advanced" && step.speakAdvanced ? step.speakAdvanced : step.speak;
  if (!name || step.id !== "opening") return base;
  return `${name}. ${base}`;
}
