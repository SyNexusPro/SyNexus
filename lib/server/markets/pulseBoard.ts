/**
 * Pulse top-100 board: CoinGecko market-cap rank + venue tickers for minute prices.
 * COINGECKO_API_KEY stays on the server (demo or pro). Binance public tickers need no key.
 */

export type PulseBoardRow = {
  id: string;
  symbol: string;
  name: string;
  priceUsd: number;
  change24hPct: number;
  marketCapUsd: number;
  rank: number;
  href: string;
  priceSource: "binance" | "coingecko" | "jupiter";
};

type GeckoMarket = {
  id: string;
  symbol: string;
  name: string;
  current_price: number | null;
  price_change_percentage_24h?: number | null;
  market_cap?: number | null;
};

type BinanceTicker = {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
};

type CacheBox = {
  at: number;
  rows: PulseBoardRow[];
  sources: { coingecko: boolean; binance: boolean; jupiter: boolean; keyed: boolean };
};

const PULSE_SIZE = 100;
const TTL_MS = 20_000;
const SOL_MINT = "So11111111111111111111111111111111111111112";

/** CoinGecko ids that map cleanly to Binance *USDT when symbol alone would collide. */
const GECKO_TO_BINANCE: Record<string, string> = {
  bitcoin: "BTCUSDT",
  ethereum: "ETHUSDT",
  solana: "SOLUSDT",
  binancecoin: "BNBUSDT",
  ripple: "XRPUSDT",
  cardano: "ADAUSDT",
  dogecoin: "DOGEUSDT",
  tron: "TRXUSDT",
  avalanche_2: "AVAXUSDT",
  "matic-network": "MATICUSDT",
  polkadot: "DOTUSDT",
  chainlink: "LINKUSDT",
  "shiba-inu": "SHIBUSDT",
  litecoin: "LTCUSDT",
  "bitcoin-cash": "BCHUSDT",
  stellar: "XLMUSDT",
  uniswap: "UNIUSDT",
  near: "NEARUSDT",
  aptos: "APTUSDT",
  sui: "SUIUSDT",
  arbitrum: "ARBUSDT",
  optimism: "OPUSDT",
  injective: "INJUSDT",
  render_token: "RENDERUSDT",
  fetch_ai: "FETUSDT",
  filecoin: "FILUSDT",
  cosmos: "ATOMUSDT",
  "the-graph": "GRTUSDT",
  aave: "AAVEUSDT",
  maker: "MKRUSDT",
  "lido-dao": "LDOUSDT",
  "internet-computer": "ICPUSDT",
  hedera_hashgraph: "HBARUSDT",
  vechain: "VETUSDT",
  algorand: "ALGOUSDT",
  fantom: "FTMUSDT",
  sand: "SANDUSDT",
  "the-sandbox": "SANDUSDT",
  decentraland: "MANAUSDT",
  axie_infinity: "AXSUSDT",
  immutable_x: "IMXUSDT",
  theta_token: "THETAUSDT",
  eos: "EOSUSDT",
  flow: "FLOWUSDT",
  tezos: "XTZUSDT",
  neo: "NEOUSDT",
  kava: "KAVAUSDT",
  "wrapped-bitcoin": "WBTCUSDT",
  "usd-coin": "USDCUSDT",
  tether: "USDTUSDT",
  dai: "DAIUSDT",
  pepe: "PEPEUSDT",
  bonk: "BONKUSDT",
  floki: "FLOKIUSDT",
  worldcoin_wld: "WLDUSDT",
  sei_network: "SEIUSDT",
  celestia: "TIAUSDT",
  jasmycoin: "JASMYUSDT",
  gala: "GALAUSDT",
  quant_network: "QNTUSDT",
  stacksos: "STXUSDT",
  blockstack: "STXUSDT",
  "bitcoin-sv": "BSVUSDT",
  monero: "XMRUSDT",
  "ethereum-classic": "ETCUSDT",
  "bitcoin-gold": "BTGUSDT",
};

let memory: CacheBox | null = null;

function num(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function geckoBaseAndHeaders(apiKey: string | undefined): { base: string; headers: Record<string, string> } {
  const key = apiKey?.trim() ?? "";
  if (!key) {
    return { base: "https://api.coingecko.com/api/v3", headers: {} };
  }
  const pro = process.env.COINGECKO_API_PLAN?.trim().toLowerCase() === "pro";
  if (pro) {
    return {
      base: "https://pro-api.coingecko.com/api/v3",
      headers: { "x-cg-pro-api-key": key },
    };
  }
  return {
    base: "https://api.coingecko.com/api/v3",
    headers: { "x-cg-demo-api-key": key },
  };
}

export function resolveBinancePair(geckoId: string, symbol: string): string | null {
  const mapped = GECKO_TO_BINANCE[geckoId];
  if (mapped) return mapped;
  const sym = symbol.trim().toUpperCase();
  if (!sym || sym === "USDT" || sym.length > 12) return null;
  return `${sym}USDT`;
}

/**
 * A venue pair is matched by ticker, so it can be a different asset or a stale, thin market.
 * CoinGecko is matched by id. When the two disagree badly, keep CoinGecko.
 */
export function venueQuoteAgrees(geckoUsd: number, venueUsd: number): boolean {
  if (!(geckoUsd > 0)) return true;
  const gap = Math.abs(venueUsd - geckoUsd) / geckoUsd;
  const dollarPegged = Math.abs(geckoUsd - 1) < 0.01;
  return gap <= (dollarPegged ? 0.005 : 0.2);
}

export function mergePulsePrices(
  geckoRows: Array<{
    id: string;
    symbol: string;
    name: string;
    priceUsd: number;
    change24hPct: number;
    marketCapUsd: number;
    rank: number;
  }>,
  binanceByPair: Map<string, { priceUsd: number; change24hPct: number }>,
  jupiterSolUsd: number | null,
): PulseBoardRow[] {
  return geckoRows.map((row) => {
    const href = `/token/${encodeURIComponent(row.id)}`;
    if (row.id === "solana" && jupiterSolUsd != null && jupiterSolUsd > 0) {
      return {
        ...row,
        priceUsd: jupiterSolUsd,
        href,
        priceSource: "jupiter" as const,
      };
    }
    const pair = resolveBinancePair(row.id, row.symbol);
    const live = pair ? binanceByPair.get(pair) : undefined;
    if (live && live.priceUsd > 0 && venueQuoteAgrees(row.priceUsd, live.priceUsd)) {
      return {
        ...row,
        priceUsd: live.priceUsd,
        change24hPct: live.change24hPct,
        href,
        priceSource: "binance" as const,
      };
    }
    return {
      ...row,
      href,
      priceSource: "coingecko" as const,
    };
  });
}

async function fetchGeckoTop(
  limit: number,
  apiKey: string | undefined,
): Promise<{ rows: GeckoMarket[]; keyed: boolean }> {
  const { base, headers } = geckoBaseAndHeaders(apiKey);
  const url = `${base}/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=${limit}&page=1&sparkline=false&price_change_percentage=24h`;
  const response = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error(`CoinGecko markets ${response.status}`);
  }
  const rows = (await response.json()) as GeckoMarket[];
  if (!Array.isArray(rows) || !rows.length) {
    throw new Error("CoinGecko returned no markets");
  }
  return { rows, keyed: Boolean(apiKey?.trim()) };
}

function parseBinanceTickers(rows: BinanceTicker[]): Map<string, { priceUsd: number; change24hPct: number }> {
  const map = new Map<string, { priceUsd: number; change24hPct: number }>();
  for (const row of rows) {
    if (!row.symbol?.endsWith("USDT")) continue;
    const priceUsd = num(row.lastPrice);
    const change24hPct = num(row.priceChangePercent);
    if (priceUsd == null || priceUsd <= 0) continue;
    map.set(row.symbol, {
      priceUsd,
      change24hPct: change24hPct ?? 0,
    });
  }
  return map;
}

/** Prefer global Binance; fall back to Binance.US when .com returns 451 (geo). */
async function fetchBinanceTickers(): Promise<Map<string, { priceUsd: number; change24hPct: number }>> {
  for (const host of ["https://api.binance.com", "https://api.binance.us"] as const) {
    try {
      const response = await fetch(`${host}/api/v3/ticker/24hr`, {
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) continue;
      const rows = (await response.json()) as BinanceTicker[];
      if (!Array.isArray(rows) || !rows.length) continue;
      const map = parseBinanceTickers(rows);
      if (map.size) return map;
    } catch {
      /* try next host */
    }
  }
  return new Map();
}

/** Coinbase Exchange stats for majors Binance.US may miss. */
async function fetchCoinbaseMajors(
  symbols: string[],
): Promise<Map<string, { priceUsd: number; change24hPct: number }>> {
  const wanted = [...new Set(symbols.map((s) => s.toUpperCase()))].slice(0, 40);
  const map = new Map<string, { priceUsd: number; change24hPct: number }>();
  await Promise.all(
    wanted.map(async (symbol) => {
      try {
        const response = await fetch(`https://api.exchange.coinbase.com/products/${symbol}-USD/stats`, {
          signal: AbortSignal.timeout(6_000),
        });
        if (!response.ok) return;
        const json = (await response.json()) as { last?: string; open?: string };
        const last = num(json.last);
        const open = num(json.open);
        if (last == null || last <= 0) return;
        const change24hPct = open != null && open > 0 ? ((last - open) / open) * 100 : 0;
        map.set(`${symbol}USDT`, { priceUsd: last, change24hPct });
      } catch {
        /* skip product */
      }
    }),
  );
  return map;
}

async function fetchJupiterSolUsd(): Promise<number | null> {
  try {
    const response = await fetch(`https://api.jup.ag/price/v3?ids=${SOL_MINT}`, {
      signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) return null;
    const json = (await response.json()) as Record<string, { usdPrice?: number } | null | undefined>;
    const price = num(json[SOL_MINT]?.usdPrice);
    return price != null && price > 0 ? price : null;
  } catch {
    return null;
  }
}

export async function loadPulseBoard(env: NodeJS.ProcessEnv = process.env): Promise<{
  rows: PulseBoardRow[];
  updatedAt: number;
  sources: CacheBox["sources"];
}> {
  const now = Date.now();
  if (memory && now - memory.at < TTL_MS) {
    return { rows: memory.rows, updatedAt: memory.at, sources: memory.sources };
  }

  const [gecko, binanceByPair, jupiterSolUsd] = await Promise.all([
    fetchGeckoTop(PULSE_SIZE, env.COINGECKO_API_KEY),
    fetchBinanceTickers().catch(() => new Map<string, { priceUsd: number; change24hPct: number }>()),
    fetchJupiterSolUsd(),
  ]);

  const ranked = gecko.rows.slice(0, PULSE_SIZE).map((row, index) => {
    const priceUsd = num(row.current_price) ?? 0;
    const change24hPct = num(row.price_change_percentage_24h) ?? 0;
    const marketCapUsd = num(row.market_cap) ?? 0;
    return {
      id: row.id,
      symbol: (row.symbol || "").toUpperCase(),
      name: row.name?.trim() || (row.symbol || "").toUpperCase(),
      priceUsd,
      change24hPct,
      marketCapUsd,
      rank: index + 1,
    };
  }).filter((row) => row.symbol && row.priceUsd > 0);

  const venueByPair = new Map(binanceByPair);
  if (venueByPair.size < 40) {
    const coinbase = await fetchCoinbaseMajors(ranked.map((row) => row.symbol)).catch(
      () => new Map<string, { priceUsd: number; change24hPct: number }>(),
    );
    for (const [pair, quote] of coinbase) {
      if (!venueByPair.has(pair)) venueByPair.set(pair, quote);
    }
  }

  const rows = mergePulsePrices(ranked, venueByPair, jupiterSolUsd);
  const sources = {
    coingecko: true,
    binance: venueByPair.size > 0,
    jupiter: jupiterSolUsd != null,
    keyed: gecko.keyed,
  };
  memory = { at: now, rows, sources };
  return { rows, updatedAt: now, sources };
}

/** Test helper — clear in-memory TTL between cases. */
export function __resetPulseBoardCacheForTests(): void {
  memory = null;
}
