export type WireBotSlug =
  | "pulse-wire"
  | "chain-wire"
  | "globe-wire"
  | "macro-wire"
  | "shield-wire";

export type WireBot = {
  slug: WireBotSlug;
  displayName: string;
  handle: string;
  beat: string;
  /** Olympus role id this desk maps to. */
  olympusRoleId: string;
};

/** Olympus News Division — five desk publishers for The Wire (not Hera). */
export const OLYMPUS_NEWS_DIVISION = "Olympus News Division";

export const WIRE_BOTS: WireBot[] = [
  {
    slug: "pulse-wire",
    displayName: "Pulse Wire",
    handle: "PulseWire",
    beat: "Live crypto market movers and price heat · Olympus News",
    olympusRoleId: "wire:market-pulse",
  },
  {
    slug: "chain-wire",
    displayName: "Chain Wire",
    handle: "ChainWire",
    beat: "Protocol, launch, and crypto headline intake · Olympus News",
    olympusRoleId: "wire:chain-news",
  },
  {
    slug: "globe-wire",
    displayName: "Globe Wire",
    handle: "GlobeWire",
    beat: "Major world events that move markets or risk · Olympus News",
    olympusRoleId: "wire:world-events",
  },
  {
    slug: "macro-wire",
    displayName: "Macro Wire",
    handle: "MacroWire",
    beat: "Rates, policy, ETF, and macro crypto drivers · Olympus News",
    olympusRoleId: "wire:macro-brief",
  },
  {
    slug: "shield-wire",
    displayName: "Shield Wire",
    handle: "ShieldWire",
    beat: "Exploits, hacks, and security alerts · Olympus News",
    olympusRoleId: "wire:security-alerts",
  },
];

export function wireBotBySlug(slug: string): WireBot | undefined {
  return WIRE_BOTS.find((bot) => bot.slug === slug);
}
