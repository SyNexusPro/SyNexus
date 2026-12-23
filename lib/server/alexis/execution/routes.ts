/**
 * Live round-trip quotes from the one approved venue, Jupiter. Quote only: no swap, signing or order endpoint is called.
 * The quoted loss already contains pool fees and price impact, so neither may be added again.
 */
export const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** Tokens on Solana that Jupiter can trade. BTC and ETH are bridged tokens, not the native coins. */
export const EXECUTION_MINTS: Readonly<Record<string, string>> = {
  SOL: "So11111111111111111111111111111111111111112",
  BTC: "cbbtcf3aa214zXHbiAZQwf4122FBYbraNdFqgw4iMij",
  ETH: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs",
  BONK: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
};
export type RouteKind = "any" | "direct";
export type RouteQuote = { route: RouteKind; roundTripLossPct: number | null; hops: number; venues: string[]; outBase: number | null; error: string | null };

type Quote = { outAmount?: string; routePlan?: { swapInfo?: { label?: string } }[]; error?: string };
let lastCall = 0;

async function quote(input: string, output: string, amount: string, kind: RouteKind, fetchImpl: typeof fetch, env: Record<string, string | undefined>): Promise<Quote> {
  // The free endpoint allows about one request a second.
  const pause = lastCall + 1_100 - Date.now();
  if (pause > 0) await new Promise((r) => setTimeout(r, pause));
  lastCall = Date.now();
  const key = env.JUPITER_API_KEY?.trim();
  const base = key ? "https://api.jup.ag/swap/v1/quote" : "https://lite-api.jup.ag/swap/v1/quote";
  const url = `${base}?inputMint=${input}&outputMint=${output}&amount=${amount}&slippageBps=50${kind === "direct" ? "&onlyDirectRoutes=true" : ""}`;
  const res = await fetchImpl(url, { headers: { accept: "application/json", ...(key ? { "x-api-key": key } : {}) }, signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(`quote returned ${res.status}`);
  return (await res.json()) as Quote;
}

export async function quoteRoundTrip(mint: string, usd: number, kinds: RouteKind[] = ["any", "direct"], fetchImpl: typeof fetch = fetch, env: Record<string, string | undefined> = process.env): Promise<RouteQuote[]> {
  const out: RouteQuote[] = [];
  for (const route of kinds) {
    try {
      const start = Math.round(usd * 1e6);
      const buy = await quote(USDC, mint, String(start), route, fetchImpl, env);
      if (!(Number(buy.outAmount) > 0)) throw new Error(buy.error ?? "no buy route");
      const sell = await quote(mint, USDC, buy.outAmount!, route, fetchImpl, env);
      if (!(Number(sell.outAmount) > 0)) throw new Error(sell.error ?? "no sell route");
      const plan = [...(buy.routePlan ?? []), ...(sell.routePlan ?? [])];
      out.push({ route, roundTripLossPct: (1 - Number(sell.outAmount) / start) * 100, hops: plan.length, venues: [...new Set(plan.map((p) => p.swapInfo?.label ?? "unknown"))], outBase: Number(buy.outAmount), error: null });
    } catch (error) {
      out.push({ route, roundTripLossPct: null, hops: 0, venues: [], outBase: null, error: (error instanceof Error ? error.message : String(error)).slice(0, 120) });
    }
  }
  return out;
}
