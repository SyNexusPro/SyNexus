/**
 * Which existing voice tool a live delegation should run.
 * A greeting or an ordinary question returns null so no specialist is called.
 */

export type VoiceLookup =
  | { tool: "venue_desk"; arguments: Record<string, never> }
  | { tool: "memory_search"; arguments: { query: string } }
  | { tool: "alexus_learning"; arguments: Record<string, never> }
  | { tool: "route_compare"; arguments: { mint: string } }
  | { tool: "gateway_status"; arguments: Record<string, never> }
  | { tool: "sentinel_status"; arguments: Record<string, never> }
  | {
      tool: "dexscreener_market";
      arguments: { address?: string; query?: string; mode?: string; chainId?: string };
    }
  | { tool: "market_cross_verify"; arguments: { address: string; chainId?: string } }
  | { tool: "defillama_tvl"; arguments: { query: string } }
  | { tool: "pyth_price"; arguments: { query: string } }
  | { tool: "coinalyze_derivatives"; arguments: { query: string } }
  | { tool: "santiment_onchain"; arguments: { asset: string; metric?: string } }
  | { tool: "arkham_intel"; arguments: { address?: string; query?: string; chain?: string } }
  | { tool: "synscan_check"; arguments: { address?: string; query?: string; chainId?: string } }
  | { tool: "wire_news"; arguments: { category?: string } }
  | { tool: "owner_diagnostics"; arguments: Record<string, never> }
  | { tool: "owner_deployment_status"; arguments: Record<string, never> }
  | { tool: "owner_brief"; arguments: Record<string, never> }
  | { tool: "owner_instructions"; arguments: { action: "list" | "save"; instruction?: string } }
  | { tool: "research"; arguments: { query: string } };

export function voiceLookupForTranscript(text: string): VoiceLookup | null {
  const said = text.replace(/\s+/g, " ").trim();
  if (said.length < 3) return null;
  const lower = said.toLowerCase();
  const mint = said.match(/\b[1-9A-HJ-NP-Za-km-z]{32,44}\b/)?.[0];
  if (/\b(multiplied by|divided by|percent of|market value|calculate|compute)\b/.test(lower) && /\d/.test(said)) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (/\b(jupiter|round-?trip|fee schedule|gmgn)\b/.test(lower) && mint) {
    return { tool: "route_compare", arguments: { mint } };
  }
  if (/\b(tvl|defi\s*llama|defillama|total value locked)\b/.test(lower)) {
    const named = said.match(/\b([A-Za-z][A-Za-z0-9]{1,24})\b/g)?.find((w) => !/^(what|is|the|tvl|for|of|on|defi|llama|defillama|total|value|locked|please|tell|me|about)$/i.test(w));
    return { tool: "defillama_tvl", arguments: { query: (named || "solana").slice(0, 48) } };
  }
  if (/\b(pyth|oracle)\b/.test(lower) || (/\b(btc|bitcoin|eth|ethereum|sol|solana)\b/.test(lower) && /\b(oracle|pyth)\b/.test(lower))) {
    const asset = /\b(btc|bitcoin)\b/.test(lower) ? "BTC" : /\b(eth|ethereum)\b/.test(lower) ? "ETH" : /\b(sol|solana)\b/.test(lower) ? "SOL" : "majors";
    return { tool: "pyth_price", arguments: { query: asset } };
  }
  if (/\b(coinalyze|funding rate|open interest|perpetual(?:s)? funding)\b/.test(lower)) {
    const asset = /\b(btc|bitcoin)\b/.test(lower) ? "BTC" : /\b(eth|ethereum)\b/.test(lower) ? "ETH" : /\b(sol|solana)\b/.test(lower) ? "SOL" : "majors";
    return { tool: "coinalyze_derivatives", arguments: { query: asset } };
  }
  if (/\b(santiment|active addresses|on[- ]chain activity|daily active)\b/.test(lower)) {
    const asset = /\b(btc|bitcoin)\b/.test(lower)
      ? "BTC"
      : /\b(eth|ethereum)\b/.test(lower)
        ? "ETH"
        : /\b(sol|solana)\b/.test(lower)
          ? "SOL"
          : "BTC";
    return { tool: "santiment_onchain", arguments: { asset, metric: "daily_active_addresses" } };
  }
  if (/\b(arkham|entity label|wallet label|who (?:owns|is) (?:this|that) (?:wallet|address)|address attribution)\b/.test(lower)) {
    const evm = said.match(/\b0x[a-fA-F0-9]{40}\b/)?.[0];
    if (evm) return { tool: "arkham_intel", arguments: { address: evm, chain: "ethereum" } };
    if (mint) return { tool: "arkham_intel", arguments: { address: mint, chain: "solana" } };
    const named = said
      .match(/\b([A-Za-z][A-Za-z0-9._-]{1,40})\b/g)
      ?.find((w) => !/^(what|who|is|the|arkham|label|entity|wallet|address|for|of|on|about|please|tell|me|attribution|owns|this|that)$/i.test(w));
    return { tool: "arkham_intel", arguments: { query: (named || said.slice(0, 48)).trim() } };
  }
  if (/\b(alexus|paper lessons?|paper trading|trade lessons?|trading lessons?)\b/.test(lower)) {
    return { tool: "alexus_learning", arguments: {} };
  }
  if (/\b(gateway status|trading gateway|venue(?:s)? (?:armed|ready)|is live trading|live trading (?:on|off|locked)|olympus lockdown)\b/.test(lower)) {
    return { tool: "gateway_status", arguments: {} };
  }
  if (/\b(sentinel(?:s)?(?: status)?|aegis|leviathan|cipher|helix lane|pulse (?:health|status))\b/.test(lower)) {
    return { tool: "sentinel_status", arguments: {} };
  }
  if (/\b(run|check|give me|show)\b.*\b(system diagnostics?|diagnostics report|system health report)\b/.test(lower)) {
    return { tool: "owner_diagnostics", arguments: {} };
  }
  if (/\b(deployment status|vercel status|production status|ota version|what(?:'s| is) deployed)\b/.test(lower)) {
    return { tool: "owner_deployment_status", arguments: {} };
  }
  if (/\b(owner brief|executive brief|daily owner report)\b/.test(lower)) {
    return { tool: "owner_brief", arguments: {} };
  }
  if (/\b(my instructions|owner instructions|what instructions have i given)\b/.test(lower)) {
    return { tool: "owner_instructions", arguments: { action: "list" } };
  }
  if (/\b(synscan)\b/.test(lower) && mint) {
    return { tool: "synscan_check", arguments: { address: mint, chainId: "solana" } };
  }
  if (/\b(the wire|wire headlines|wire news)\b/.test(lower)) {
    return { tool: "wire_news", arguments: { category: "all" } };
  }
  if (/\b(synexus|titan ai|codebase|deployment|database|system state|investigate|what should i know|anything important|look up|research|where is|implemented)\b/.test(lower)) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (mint || /\b(safe|risk|rug|security|holders?|scan this|cross[- ]?check)\b/.test(lower)) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (/\b(news|headline|wire|social intelligence)\b/.test(lower)) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (/\b(dex ?screener|token boosts?|trending metas?|pair discovery|liquidity|volume|mcap|market ?cap)\b/.test(lower) || mint) {
    if (/\bboosts?\b/.test(lower)) {
      return { tool: "dexscreener_market", arguments: { mode: "boosts" } };
    }
    if (/\btrending|metas?\b/.test(lower)) {
      return { tool: "dexscreener_market", arguments: { mode: "trending" } };
    }
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (
    /\b(remember|you told me|research note|last time we|youtube|video|headline|news about|what (?:have you|did you) learn|trading (?:tip|advice|setup)|learn(?:ed|ing)? about)\b/.test(
      lower,
    )
  ) {
    return { tool: "memory_search", arguments: { query: said.slice(0, 240) } };
  }
  if (/\b(price|priced|trading at|last price|venues?|ticker|how much is|market (?:for|on)|what's going on with)\b/.test(lower)) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  if (/\b(coin|token|solana|crypto|chart|holders?)\b/.test(lower) && said.length >= 12) {
    return { tool: "research", arguments: { query: said.slice(0, 240) } };
  }
  return null;
}
