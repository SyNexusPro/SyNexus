export type NewsCategory = "crypto" | "world" | "macro" | "security";
export type NewsFreshness = "FRESH" | "RECENT" | "STALE" | "UNKNOWN";

export type CryptoNewsItem = {
  id: string;
  title: string;
  url: string;
  source: string;
  /** Unix ms timestamp when provided by publisher; 0 when unknown (never shown as "Just now"). */
  publishedAt: number;
  publishedAtIso?: string | null;
  body: string;
  category: NewsCategory;
  categories: string[];
  impact: "high" | "medium" | "watch";
  freshness: NewsFreshness;
  imageUrl?: string | null;
  insight: string;
};

type WireNewsApiResponse = {
  ok?: boolean;
  generatedAt?: string;
  count?: number;
  available?: boolean;
  items?: CryptoNewsItem[];
  error?: string;
};

export function isSafeNewsLink(raw: string | null | undefined): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * Fetch curated, deduplicated, spam-filtered crypto & world news via SyNexus's server-backed
 * `/api/wire/news` endpoint (works identically on production web and Capacitor iOS without CORS issues).
 */
export async function fetchCryptoNewsIntel(
  limit = 40,
  options: { category?: string; impact?: string } = {},
): Promise<CryptoNewsItem[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (options.category && options.category !== "all") params.set("category", options.category);
  if (options.impact && options.impact !== "all") params.set("impact", options.impact);

  const response = await fetch(`/api/wire/news?${params.toString()}`, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    throw new Error("News feed unavailable right now.");
  }
  const json = (await response.json()) as WireNewsApiResponse;
  const rows = Array.isArray(json.items) ? json.items : [];
  return rows
    .filter((item) => Boolean(item && item.title && isSafeNewsLink(item.url)))
    .slice(0, limit);
}

/** Honest relative time formatting — never fabricates "Just now" when timestamp is absent. */
export function formatNewsTime(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "Time unavailable";
  const delta = Date.now() - ms;
  if (delta < 0) return "Time unavailable";
  const mins = Math.max(1, Math.round(delta / 60_000));
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours}h ago`;
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}
