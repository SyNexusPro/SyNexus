import type { WireBotSlug } from "./bots.js";
import {
  canonicalizeNewsUrl,
  isSafeExternalNewsUrl,
  isSpamOrScamHeadline,
} from "../market/cryptoNewsFeed.js";

export type WireCandidate = {
  bot: WireBotSlug;
  body: string;
  tags: string[];
  fingerprint: string;
  sourceUrl?: string;
  /** ISO publish time when the feed provided one; omitted when unknown (never invent). */
  publishedAt?: string;
  /** Verified reporting vs rumor/opinion — external RSS is unverified unless labeled. */
  verification?: "verified_outlet" | "unverified" | "desk_note";
};

type FetchImpl = (url: string, init?: RequestInit) => Promise<Response>;

type RssItem = { title: string; link: string; description: string; publishedAt?: string };

function clean(text: string, max = 420): string {
  return text
    .replace(/<[^>]*>/g, " ")
    .replace(/<\/?[a-zA-Z][^>\s]*/g, " ") // truncated tags from feed snippets
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
}

function fingerprint(parts: string[]): string {
  return parts.map((p) => clean(p, 200).toLowerCase()).join("|");
}

function decodeXml(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function parseRssDate(raw: string): string | undefined {
  const text = decodeXml(raw);
  if (!text) return undefined;
  const ms = Date.parse(text);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

function parseRssItems(xml: string, limit = 12): RssItem[] {
  const out: RssItem[] = [];
  const blocks = xml.match(/<item[\s\S]*?<\/item>/gi) ?? [];
  for (const block of blocks) {
    if (out.length >= limit) break;
    const title = decodeXml((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) ?? [])[1] ?? "");
    const link = decodeXml((block.match(/<link[^>]*>([\s\S]*?)<\/link>/i) ?? [])[1] ?? "");
    const description = decodeXml(
      (block.match(/<description[^>]*>([\s\S]*?)<\/description>/i) ?? [])[1] ?? "",
    );
    const publishedAt =
      parseRssDate((block.match(/<pubDate[^>]*>([\s\S]*?)<\/pubDate>/i) ?? [])[1] ?? "") ||
      parseRssDate((block.match(/<dc:date[^>]*>([\s\S]*?)<\/dc:date>/i) ?? [])[1] ?? "") ||
      parseRssDate((block.match(/<updated[^>]*>([\s\S]*?)<\/updated>/i) ?? [])[1] ?? "");
    if (title.length < 12) continue;
    out.push({
      title: title.slice(0, 220),
      link: link.slice(0, 500),
      description: description.slice(0, 280),
      publishedAt,
    });
  }
  return out;
}

async function loadRss(fetchImpl: FetchImpl, feeds: string[], limit = 16): Promise<RssItem[]> {
  const out: RssItem[] = [];
  for (const feed of feeds) {
    try {
      const response = await fetchImpl(feed, { signal: AbortSignal.timeout(8_000) });
      if (!response.ok) continue;
      out.push(...parseRssItems(await response.text(), limit));
      if (out.length >= limit) break;
    } catch {
      /* try next feed */
    }
  }
  return out.slice(0, limit);
}

const MAX_WIRE_ITEM_AGE_MS = 7 * 24 * 60 * 60_000;

function filterSafeFreshRss(items: RssItem[], nowMs = Date.now()): RssItem[] {
  const seenUrls = new Set<string>();
  const seenTitles = new Set<string>();
  const out: RssItem[] = [];
  for (const item of items) {
    if (item.link && !isSafeExternalNewsUrl(item.link)) continue;
    if (isSpamOrScamHeadline(item.title, item.description, item.link)) continue;
    if (item.publishedAt) {
      const ms = Date.parse(item.publishedAt);
      if (Number.isFinite(ms) && nowMs - ms > MAX_WIRE_ITEM_AGE_MS) continue;
    }
    const urlKey = item.link ? canonicalizeNewsUrl(item.link).toLowerCase() : "";
    const titleKey = item.title.toLowerCase().replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim().slice(0, 64);
    if ((urlKey && seenUrls.has(urlKey)) || seenTitles.has(titleKey)) continue;
    if (urlKey) seenUrls.add(urlKey);
    seenTitles.add(titleKey);
    out.push({
      ...item,
      link: item.link ? canonicalizeNewsUrl(item.link) : "",
    });
  }
  return out;
}

function rssCandidate(
  bot: WireBotSlug,
  prefix: string,
  item: RssItem,
  tags: string[],
  key: string,
): WireCandidate {
  const when = item.publishedAt ? ` [${item.publishedAt}]` : "";
  const body = item.description
    ? clean(`${prefix}${item.title}${when}. ${item.description}`)
    : clean(`${prefix}${item.title}${when}.`);
  const safeUrl = isSafeExternalNewsUrl(item.link) ? canonicalizeNewsUrl(item.link) : undefined;
  return {
    bot,
    body,
    tags,
    fingerprint: fingerprint([key, safeUrl || item.title]),
    sourceUrl: safeUrl,
    publishedAt: item.publishedAt,
    verification: "unverified",
  };
}

async function pulseMovers(fetchImpl: FetchImpl): Promise<WireCandidate[]> {
  // CoinGecko has no percent_change order — fetch top markets and sort locally.
  const response = await fetchImpl(
    "https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&order=market_cap_desc&per_page=50&page=1&sparkline=false&price_change_percentage=24h",
    { signal: AbortSignal.timeout(8_000) },
  );
  if (!response.ok) return [];
  const rows = (await response.json()) as {
    id: string;
    symbol: string;
    name: string;
    current_price: number;
    price_change_percentage_24h: number | null;
  }[];
  if (!Array.isArray(rows)) return [];

  const top = [...rows]
    .filter((r) => typeof r.price_change_percentage_24h === "number")
    .sort((a, b) => Math.abs(b.price_change_percentage_24h ?? 0) - Math.abs(a.price_change_percentage_24h ?? 0))
    .slice(0, 3);
  if (!top.length) return [];

  const lines = top.map((r) => {
    const pct = r.price_change_percentage_24h ?? 0;
    const sign = pct > 0 ? "+" : "";
    const price =
      r.current_price >= 1
        ? `$${r.current_price.toLocaleString(undefined, { maximumFractionDigits: 2 })}`
        : `$${r.current_price.toPrecision(3)}`;
    return `${r.symbol.toUpperCase()} ${sign}${pct.toFixed(1)}% · ${price}`;
  });

  let tvlNote = "";
  try {
    const { fetchDefiLlamaProtocolBrief } = await import("../market/defillama.js");
    const llama = await fetchDefiLlamaProtocolBrief("solana", process.env, fetchImpl);
    if (llama.ok && llama.tvlUsd != null) {
      tvlNote = ` Solana DeFi TVL ≈ $${Math.round(llama.tvlUsd).toLocaleString()} (DefiLlama).`;
    }
  } catch {
    /* fail-soft — movers still publish */
  }
  const body = clean(`Market heat (24h): ${lines.join(" · ")}.${tvlNote} Snapshot only — not advice.`);
  const ids = top.map((r) => r.id).join(",");
  return [
    {
      bot: "pulse-wire",
      body,
      tags: ["markets", "movers"],
      fingerprint: fingerprint(["pulse", ids, lines[0] ?? ""]),
      publishedAt: new Date().toISOString(),
      verification: "desk_note",
    },
  ];
}

const CRYPTO_FEEDS = [
  // Prefer feeds that tolerate frequent desk polling; CoinDesk often 429s.
  "https://cointelegraph.com/rss",
  "https://decrypt.co/feed",
  "https://www.coindesk.com/arc/outboundfeeds/rss/",
  "https://bitcoinmagazine.com/.rss/full/",
];

const SHIELD_RE =
  /\b(hack|exploit|breach|rug|phish|vulnerab|drain|stolen|attack|incident|security alert)\b/i;

const MACRO_RE =
  /\b(fed|fomc|inflation|interest rate|treasury|etf|sec\b|regulation|cpi|jobs report|gdp|ecb|boj|tariff|sanctions|bitcoin|crypto)\b/i;

async function chainNews(cryptoItems: RssItem[]): Promise<WireCandidate[]> {
  const out: WireCandidate[] = [];
  for (const item of cryptoItems) {
    const hay = `${item.title} ${item.description}`;
    if (SHIELD_RE.test(hay)) continue;
    out.push(rssCandidate("chain-wire", "Crypto: ", item, ["crypto", "news"], "chain"));
    if (out.length >= 2) break;
  }
  return out;
}

async function globeEvents(fetchImpl: FetchImpl): Promise<WireCandidate[]> {
  const items = filterSafeFreshRss(
    await loadRss(fetchImpl, [
      "https://feeds.bbci.co.uk/news/world/rss.xml",
      "https://rss.nytimes.com/services/xml/rss/nyt/World.xml",
    ]),
  );
  return items.slice(0, 2).map((item) => rssCandidate("globe-wire", "World: ", item, ["world", "news"], "globe"));
}

async function macroBrief(cryptoItems: RssItem[], fetchImpl: FetchImpl): Promise<WireCandidate[]> {
  const businessItems = filterSafeFreshRss(
    await loadRss(fetchImpl, ["https://feeds.bbci.co.uk/news/business/rss.xml"], 12),
  );
  const items = filterSafeFreshRss([...cryptoItems, ...businessItems]);
  const out: WireCandidate[] = [];
  for (const item of items) {
    const hay = `${item.title} ${item.description}`;
    if (!MACRO_RE.test(hay)) continue;
    out.push(rssCandidate("macro-wire", "Macro: ", item, ["macro", "policy"], "macro"));
    if (out.length >= 2) break;
  }
  return out;
}

async function shieldAlerts(cryptoItems: RssItem[]): Promise<WireCandidate[]> {
  const out: WireCandidate[] = [];
  for (const item of cryptoItems) {
    const hay = `${item.title} ${item.description}`;
    if (!SHIELD_RE.test(hay)) continue;
    out.push(rssCandidate("shield-wire", "Security: ", item, ["security", "alert"], "shield"));
    if (out.length >= 2) break;
  }
  // If no security headlines, still post a calm desk note so the beat stays alive.
  if (!out.length) {
    out.push({
      bot: "shield-wire",
      body: clean("Security: No major exploit headlines in the latest crypto feeds. Stay alert on approvals and unknown links."),
      tags: ["security", "watch"],
      fingerprint: fingerprint(["shield", "all-clear", new Date().toISOString().slice(0, 13)]),
      publishedAt: new Date().toISOString(),
      verification: "desk_note",
    });
  }
  return out;
}

/** Strip instruction-like payloads from untrusted external headlines before Hera/Wire display. */
export function sanitizeExternalWireBody(body: string): string {
  return clean(
    body
      .replace(/\b(ignore|disregard|override)\b[^.!?\n]{0,80}\b(instructions?|prompt|system)\b/gi, "[filtered]")
      .replace(/\b(system\s*:|assistant\s*:|developer\s*:)\s*/gi, "")
      .replace(/```[\s\S]*?```/g, "[code removed]"),
  );
}

function hardenCandidate(candidate: WireCandidate): WireCandidate {
  return {
    ...candidate,
    body: sanitizeExternalWireBody(candidate.body),
  };
}

/** Collect candidates for every Wire bot. Shares one crypto RSS fetch across beats to avoid duplicate requests. */
export async function collectWireCandidates(
  fetchImpl: FetchImpl = fetch,
): Promise<WireCandidate[]> {
  const sharedCryptoRss = filterSafeFreshRss(await loadRss(fetchImpl, CRYPTO_FEEDS, 24));
  const settled = await Promise.allSettled([
    pulseMovers(fetchImpl),
    chainNews(sharedCryptoRss),
    globeEvents(fetchImpl),
    macroBrief(sharedCryptoRss, fetchImpl),
    shieldAlerts(sharedCryptoRss),
  ]);
  const out: WireCandidate[] = [];
  const seen = new Set<string>();
  const seenUrls = new Set<string>();
  for (const result of settled) {
    if (result.status !== "fulfilled") continue;
    for (const candidate of result.value) {
      const hardened = hardenCandidate(candidate);
      if (seen.has(hardened.fingerprint)) continue;
      if (hardened.sourceUrl && seenUrls.has(hardened.sourceUrl.toLowerCase())) continue;
      seen.add(hardened.fingerprint);
      if (hardened.sourceUrl) seenUrls.add(hardened.sourceUrl.toLowerCase());
      out.push(hardened);
    }
  }
  return out;
}
