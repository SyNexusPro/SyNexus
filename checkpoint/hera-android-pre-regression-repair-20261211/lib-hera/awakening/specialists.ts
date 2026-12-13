/**
 * Educational specialists under Hera.
 * They supply plain-language briefs only. No face, voice, wallet, or chat surface.
 * Hera remains the sole member-facing instructor.
 */

import { breakItDown, breakItDownShort, isTeachRequest, type PlainBreakdown } from "./teachPlain";

export type AcademySpecialistId = "markets" | "security" | "product" | "risk";

export type AcademySpecialist = {
  id: AcademySpecialistId;
  label: string;
  prepares: string;
};

export const ACADEMY_SPECIALISTS: readonly AcademySpecialist[] = [
  {
    id: "markets",
    label: "Markets",
    prepares: "Everyday explanations of price feeds, charts, liquidity, coins, and tokens for Hera to teach.",
  },
  {
    id: "security",
    label: "Security",
    prepares: "Simple warnings about scams, keys, scans, and approvals for Hera to teach.",
  },
  {
    id: "product",
    label: "Product",
    prepares: "Plain walkthroughs of the desk, wallet boundaries, Wire, Forge, and membership for Hera to teach.",
  },
  {
    id: "risk",
    label: "Risk",
    prepares: "Honest loss language, practice-desk rules, and “not available yet” notices for Hera to teach.",
  },
] as const;

const LESSON_SPECIALIST: Record<string, AcademySpecialistId> = {
  awakening: "product",
  dashboard: "product",
  "crypto-basics": "markets",
  "fees-and-swaps": "markets",
  "defi-plain": "markets",
  synscan: "security",
  charts: "markets",
  wallet: "security",
  "scam-awareness": "security",
  security: "security",
  membership: "product",
  community: "product",
  trading: "risk",
  "practice-desk": "risk",
  "copy-trading": "risk",
};

export function specialistForLesson(lessonId: string): AcademySpecialist {
  const id = LESSON_SPECIALIST[lessonId] ?? "product";
  return ACADEMY_SPECIALISTS.find((entry) => entry.id === id) ?? ACADEMY_SPECIALISTS[2]!;
}

type EducationTopic = {
  specialist: AcademySpecialistId;
  test: RegExp;
  parts: PlainBreakdown;
};

/** Broad crypto topics Hera can break down without inventing prices or unlocking access. */
const EDUCATION_TOPICS: EducationTopic[] = [
  {
    specialist: "markets",
    test: /\b(cryptocurrency|crypto\b|digital asset)\b/i,
    parts: {
      plain: "crypto is internet money and internet assets that live on a shared computer network.",
      meaning: "instead of one bank keeping the list, many computers keep the same list of who owns what.",
      why: "you can send value without a bank in the middle, but mistakes and scams are also easier.",
      tip: "I teach with live SyNexus screens. If a number is missing, it says Unavailable. I will not invent a price.",
    },
  },
  {
    specialist: "markets",
    test: /\b(blockchain|block chain|ledger)\b/i,
    parts: {
      plain: "a blockchain is a shared notebook that everyone can check, but almost nobody can secretly erase.",
      meaning: "each new page of transfers gets locked onto the last page, so the history stays in order.",
      why: "that shared notebook is how crypto proves a send really happened.",
      tip: "SyNexus shows live results from that world. Blank or Unavailable means the feed did not send that fact.",
    },
  },
  {
    specialist: "markets",
    test: /\b(coin vs token|token vs coin|what is (a )?coin|what is (a )?token|coins? and tokens?)\b/i,
    parts: {
      plain: "a coin is like the native money of a highway. a token is like a ticket that rides on that highway.",
      meaning: "the coin usually pays the network fee. the token is a separate asset with its own contract address.",
      why: "sending a token on the wrong highway can lose it forever.",
      tip: "always match the asset to the network before you send. I never ask for a recovery phrase.",
    },
  },
  {
    specialist: "markets",
    test: /\b(bitcoin|btc)\b/i,
    parts: {
      plain: "Bitcoin is the first widely used cryptocurrency.",
      meaning: "it is digital money with a fixed issuance schedule, tracked on its own blockchain.",
      why: "people use it as a store of value or a transfer of value, but the price can move a lot.",
      tip: "I will not invent Bitcoin’s price. Open a live coin page in SyNexus when the feed has data.",
    },
  },
  {
    specialist: "markets",
    test: /\b(ethereum|eth\b|smart contract)\b/i,
    parts: {
      plain: "Ethereum is a blockchain that can run little programs called smart contracts.",
      meaning: "those programs can hold tokens, run swaps, or follow rules without a human clerk.",
      why: "powerful tools also mean buggy or malicious contracts can hurt people who sign blindly.",
      tip: "scan unfamiliar contracts with SyNScan. A clear scan is still not a safety promise.",
    },
  },
  {
    specialist: "markets",
    test: /\b(solana|sol\b)\b/i,
    parts: {
      plain: "Solana is a fast blockchain many SyNexus tools watch closely.",
      meaning: "transfers and token activity can confirm quickly, and SOL is the coin that pays fees there.",
      why: "speed is helpful, but you still must match assets to the Solana network and verify addresses.",
      tip: "use live SyNexus panels for Solana tokens. Missing fields stay Unavailable.",
    },
  },
  {
    specialist: "markets",
    test: /\b(stablecoin|usdc|usdt|dai)\b/i,
    parts: {
      plain: "a stablecoin is a crypto token designed to stay near a steady value, often one U.S. dollar.",
      meaning: "it tries to reduce wild price swings compared with coins like Bitcoin.",
      why: "“stable” is a design goal, not a guarantee. Issuers, banks, and markets can still fail.",
      tip: "I will not promise a stablecoin stays at one dollar. Read live data only.",
    },
  },
  {
    specialist: "markets",
    test: /\b(gas|network fee|transaction fee|priority fee)\b/i,
    parts: {
      plain: "a network fee is the tip you pay computers to process your transfer.",
      meaning: "on some chains people call that tip gas. higher tips can move faster when the network is busy.",
      why: "fees come out of your wallet even if the transfer fails or you typed the wrong address.",
      tip: "review the fee in your own wallet before you sign. CrYpt Academy lessons never submit a fee for you.",
    },
  },
  {
    specialist: "markets",
    test: /\b(swap|exchange|dex|cex|decentralized exchange|centralized exchange)\b/i,
    parts: {
      plain: "a swap trades one crypto for another. a DEX does that on-chain. a CEX is a company website or app.",
      meaning: "on a DEX your wallet signs the trade. on a CEX the company holds balances for you until you withdraw.",
      why: "each path has different risks: contract risk on a DEX, custody and account risk on a CEX.",
      tip: "SyNexus lessons do not place swaps. If trading is enabled later, only use the real trade screen.",
    },
  },
  {
    specialist: "markets",
    test: /\b(slippage|price impact)\b/i,
    parts: {
      plain: "slippage is when the price you get is a little worse than the price you glanced at.",
      meaning: "busy markets or thin liquidity can move the price while your trade is confirming.",
      why: "large orders in thin pools can pay much more than you expected.",
      tip: "thin liquidity on SyNScan or a coin page is a warning. I will not invent a fill price.",
    },
  },
  {
    specialist: "markets",
    test: /\b(liquidity|liquid)\b/i,
    parts: {
      plain: "liquidity means how easy it is to buy or sell without knocking the price around.",
      meaning: "deep liquidity is like a busy marketplace. thin liquidity is like one quiet stall.",
      why: "thin liquidity makes exits hard and scams easier to dress up with fake charts.",
      tip: "if SyNexus shows thin liquidity or Unavailable, treat that as incomplete information, not safety.",
    },
  },
  {
    specialist: "markets",
    test: /\b(market cap|marketcap|fully diluted)\b/i,
    parts: {
      plain: "market cap is a rough size label: price times how many coins are circulating, when both numbers exist.",
      meaning: "it is not a grade, a promise, or proof something is undervalued.",
      why: "bad tokens can show big market-cap stories with weak liquidity or fake volume.",
      tip: "SyNexus only shows market cap when the live feed sent it. Otherwise it stays Unavailable.",
    },
  },
  {
    specialist: "markets",
    test: /\b(volume)\b/i,
    parts: {
      plain: "volume is how much trading happened in a time window.",
      meaning: "higher volume can mean more activity. it can also be washed or misleading.",
      why: "volume alone does not prove a token is healthy.",
      tip: "read volume only when the feed provides it. I will not invent volume.",
    },
  },
  {
    specialist: "markets",
    test: /\b(candlestick|candle|green candle|red candle|ohlc)\b/i,
    parts: {
      plain: "a candle is a tiny story of price for one time box.",
      meaning: "the body shows open to close. the wicks show the high and the low. green usually closed up. red usually closed down.",
      why: "candles help you see movement without reading every tick.",
      tip: "SyNexus draws candles only from live history. No history means no invented candle.",
    },
  },
  {
    specialist: "markets",
    test: /\b(volatility|volatile|pump|dump)\b/i,
    parts: {
      plain: "volatility means the price jumps around a lot.",
      meaning: "crypto can rise or fall quickly compared with everyday cash in a bank account.",
      why: "big swings can create opportunity and also fast losses.",
      tip: "I never promise profits. Use live charts when history exists, and size risk carefully in real life.",
    },
  },
  {
    specialist: "markets",
    test: /\b(bull market|bear market|bullish|bearish)\b/i,
    parts: {
      plain: "bullish talk means people expect prices up. bearish talk means people expect prices down.",
      meaning: "these are moods and opinions, not facts you can cash at a window.",
      why: "crowd mood can change overnight and does not protect your money.",
      tip: "I will not call a guaranteed bull or bear run. Read live data and keep risk language honest.",
    },
  },
  {
    specialist: "markets",
    test: /\b(defi|decentralized finance|yield|apy|staking|lend|borrow)\b/i,
    parts: {
      plain: "DeFi is finance run by smart contracts instead of a traditional bank lobby.",
      meaning: "staking, lending, and yield tools can look like interest, but the rules live in code and markets.",
      why: "high advertised APY often hides smart-contract risk, illiquidity, or temporary rewards that end.",
      tip: "I will not promise yield. SyNexus will not move funds into a DeFi position from a lesson.",
    },
  },
  {
    specialist: "markets",
    test: /\b(nft|nfts|non-?fungible)\b/i,
    parts: {
      plain: "an NFT is a unique digital item tracked on a blockchain.",
      meaning: "it proves a particular token id is linked to your address, not that the artwork has lasting value.",
      why: "people confuse ownership of a token with copyright, price floors, or future profits.",
      tip: "I will not invent NFT floor prices. Treat hype as hype.",
    },
  },
  {
    specialist: "security",
    test: /\b(seed phrase|recovery phrase|secret phrase|mnemonic)\b/i,
    parts: {
      plain: "a recovery phrase is the master key to a self-custody wallet, written as ordinary words.",
      meaning: "anyone who has those words can move your funds. SyNexus never needs them.",
      why: "phishing sites and fake support chase that phrase because it is total access.",
      tip: "I will never ask for your recovery phrase. Close any chat that does.",
    },
  },
  {
    specialist: "security",
    test: /\b(private key|secret key)\b/i,
    parts: {
      plain: "a private key is the secret code that proves a wallet belongs to you.",
      meaning: "it is more raw than a recovery phrase, and just as dangerous if leaked.",
      why: "sharing it is like handing someone a signed blank check to your whole balance.",
      tip: "I will never ask for a private key. CrYpt Academy wallet steps are simulations only.",
    },
  },
  {
    specialist: "security",
    test: /\b(public (key|address)|wallet address|receive address)\b/i,
    parts: {
      plain: "your public address is the shareable inbox for crypto.",
      meaning: "people can send to it. they should not be able to spend from it without your keys.",
      why: "you still must match the network, or funds can go to the wrong place.",
      tip: "copy addresses carefully. SyNexus does not hold your keys.",
    },
  },
  {
    specialist: "security",
    test: /\b(scam|phishing|drain|fake support|rug|honeypot)\b/i,
    parts: {
      plain: "crypto scams try to trick you into handing over keys, approvals, or deposits.",
      meaning: "phishing links, fake support, honeypots that block sells, and rugs that yank liquidity are common patterns.",
      why: "once funds leave your wallet, recovery is often impossible.",
      tip: "I never ask for secrets. Use SyNScan for live rows, and remember a clear scan is not a safety guarantee.",
    },
  },
  {
    specialist: "security",
    test: /\b(approval|allowance|connect (your )?wallet|sign(ing)? (this )?message)\b/i,
    parts: {
      plain: "an approval is permission for a contract to move a token later.",
      meaning: "connecting a wallet or signing can be harmless, or it can open a drain if the site is bad.",
      why: "surprise approvals are a top way wallets get emptied.",
      tip: "refuse approvals you do not understand. Lessons never submit an approval for you.",
    },
  },
  {
    specialist: "security",
    test: /\b(synscan|scan|contract address|holder concentration|honeypot)\b/i,
    parts: {
      plain: "SyNScan is your flashlight for a token contract.",
      meaning: "you paste a name, symbol, or address and read only the risk rows the live feed returned.",
      why: "concentrated holders and thin liquidity are warning signs, not automatic proof of a scam or of safety.",
      tip: "Unavailable means that check did not come back. I will not call a token safe from a clear scan alone.",
    },
  },
  {
    specialist: "product",
    test: /\b(wallet|send|receive)\b/i,
    parts: {
      plain: "a crypto wallet is an app that holds keys and helps you sign sends.",
      meaning: "SyNexus can connect to show a public address, but it does not keep your recovery phrase.",
      why: "you stay in control of signing, fees, and destinations.",
      tip: "CrYpt Academy wallet lessons are simulations. No funds move.",
    },
  },
  {
    specialist: "product",
    test: /\b(wire|forge|community|pantheon|membership|trial|next level)\b/i,
    parts: {
      plain: "the Wire is social. the Forge is creative. membership tiers unlock what your plan already allows.",
      meaning: "Pricing explains Next Level, Pantheon, and the complimentary trial in plain product language.",
      why: "lessons can preview doors. they cannot kick those doors open.",
      tip: "I cannot grant Pantheon or paid access from CrYpt Academy.",
    },
  },
  {
    specialist: "risk",
    test: /\b(fomo|fud|dyor)\b/i,
    parts: {
      plain: "FOMO is fear of missing out. FUD is fear, uncertainty, and doubt. DYOR means do your own research.",
      meaning: "feelings and slogans are not a research process.",
      why: "rushing because a crowd is loud is how people skip scans, fees, and size checks.",
      tip: "slow down. use live SyNexus tools. I never promise you will not miss a move or catch a bottom.",
    },
  },
  {
    specialist: "risk",
    test: /\b(dca|dollar.?cost|position size|risk management|stop loss)\b/i,
    parts: {
      plain: "position size is how much you put at risk. DCA means buying in smaller chunks over time.",
      meaning: "these are ways people try to avoid betting everything on one moment. they still can lose money.",
      why: "crypto can fall after any plan. a stop or a schedule is not a shield.",
      tip: "I never promise returns. Practice-desk talk stays simulated and places no live order.",
    },
  },
  {
    specialist: "risk",
    test: /\b(paper trade|practice desk|practice balance|simulate trade|simulation)\b/i,
    parts: {
      plain: "the practice desk is rehearsal language for size and fees.",
      meaning: "we talk through the steps with no funded balance and no venue order.",
      why: "rehearsal builds calm before real signatures.",
      tip: "simulation only. live trading uses only the trade screen that is actually enabled.",
    },
  },
  {
    specialist: "risk",
    test: /\b(copy trading|alexis|profit|win rate|guaranteed|passive income)\b/i,
    parts: {
      plain: "copy trading and Alexis are not built into SyNexus.",
      meaning: "nobody here should show you a fake bot or a fake win rate.",
      why: "guaranteed profit talk is a warning sign in crypto.",
      tip: "trading can lose money. I never promise profits, win rates, or returns.",
    },
  },
];

export function educationBrief(
  question: string,
  level: "beginner" | "intermediate" | "advanced" = "beginner",
): { specialist: AcademySpecialistId; answer: string } | null {
  const trimmed = question.trim();
  if (!trimmed) return null;
  for (const topic of EDUCATION_TOPICS) {
    if (!topic.test.test(trimmed)) continue;
    const answer =
      level === "advanced" ? breakItDownShort(topic.parts) : breakItDown(topic.parts);
    return { specialist: topic.specialist, answer };
  }
  if (isTeachRequest(trimmed)) {
    return {
      specialist: "product",
      answer: breakItDown({
        plain: "I can break almost any crypto idea into everyday words.",
        meaning:
          "ask about blockchain, coins, tokens, fees, swaps, charts, wallets, scams, DeFi, NFTs, risk, or a SyNexus screen.",
        why: "clear words help you act slower and safer than hype does.",
        tip: "say “Hera, explain …” or “show me …” and I will teach on the live app when a lesson exists.",
      }),
    };
  }
  return null;
}

export function specialistIntro(specialistId: AcademySpecialistId): string {
  const specialist = ACADEMY_SPECIALISTS.find((entry) => entry.id === specialistId);
  if (!specialist) return "I am Hera. A specialist note under me prepared this lesson.";
  return `I am Hera. My ${specialist.label} specialist prepared simple notes for me to teach. ${specialist.prepares}`;
}
