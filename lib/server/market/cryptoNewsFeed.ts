/**
 * Crypto headlines for Hera and The Wire.
 * CryptoCompare is used when it answers. A 401 or outage falls back to public RSS.
 * Headlines are cached briefly so repeated reads do not hammer the sources.
 */

export type CryptoHeadline = {
  source: string;
  title: string;
};

type Cache = { at: number; items: CryptoHeadline[] };

const CACHE_TTL_MS = 60_000;
let cache: Cache | null = null;

function titlesFromRss(xml: string, source: string): CryptoHeadline[] {
  return [...xml.matchAll(/<item[\s\S]*?<title[^>]*>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/gi)]
    .map((match) => match[1]?.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim())
    .filter((title): title is string => Boolean(title && title.length >= 12))
    .slice(0, 6)
    .map((title) => ({ source, title }));
}

export async function fetchCryptoHeadlines(
  fetchImpl: typeof fetch = fetch,
  env: Record<string, string | undefined> = process.env,
): Promise<CryptoHeadline[]> {
  if (cache && Date.now() - cache.at < CACHE_TTL_MS) return cache.items;
  const key = (env.CRYPTOCOMPARE_API_KEY || env.CRYPTOCOMPARE_KEY || "").trim();
  const headers: Record<string, string> = { accept: "application/json" };
  if (key) headers.authorization = `Apikey ${key}`;
  const items: CryptoHeadline[] = [];
  try {
    const response = await fetchImpl("https://min-api.cryptocompare.com/data/v2/news/?lang=EN&extraParams=synexus-hera", {
      headers,
      signal: AbortSignal.timeout(8_000),
    });
    if (response.ok) {
      const body = (await response.json()) as { Data?: Array<{ title?: string; source_info?: { name?: string } }> };
      for (const item of (body.Data ?? []).slice(0, 8)) {
        const title = (item.title || "").replace(/\s+/g, " ").trim();
        if (title.length >= 12) items.push({ source: item.source_info?.name || "CryptoCompare", title });
      }
    }
  } catch {
    /* fall through to RSS */
  }
  if (!items.length) {
    const feeds = [
      ["CoinDesk", "https://www.coindesk.com/arc/outboundfeeds/rss/"],
      ["Cointelegraph", "https://cointelegraph.com/rss"],
    ] as const;
    for (const [source, url] of feeds) {
      try {
        const feed = await fetchImpl(url, {
          signal: AbortSignal.timeout(8_000),
          headers: { accept: "application/rss+xml, text/xml" },
        });
        if (!feed.ok) continue;
        items.push(...titlesFromRss(await feed.text(), source));
      } catch {
        /* try the next Wire feed */
      }
      if (items.length >= 6) break;
    }
  }
  if (items.length) cache = { at: Date.now(), items };
  return items;
}

export function formatCryptoHeadlines(items: CryptoHeadline[]): string {
  if (!items.length) return "News feed: UNAVAILABLE. Do not invent headlines.";
  const fromWire = items.every((item) => item.source === "CoinDesk" || item.source === "Cointelegraph");
  const prefix = fromWire ? "News headlines from The Wire sources" : "News headlines";
  return `${prefix}: ${items.slice(0, 6).map((item) => `${item.source}: ${item.title}`).join(" | ")}`;
}
