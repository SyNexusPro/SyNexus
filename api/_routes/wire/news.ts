import type { IncomingMessage, ServerResponse } from "node:http";
import { useApiRoute, type ViteDevServer } from "../viteDevServer.js";
import {
  fetchCryptoHeadlines,
  type CryptoHeadline,
  type NewsCategory,
  type NewsImpact,
} from "../../../lib/server/market/cryptoNewsFeed.js";

type Env = Record<string, string | undefined>;

const VALID_CATEGORIES = new Set<NewsCategory>(["crypto", "world", "macro", "security"]);
const VALID_IMPACTS = new Set<NewsImpact>(["high", "medium", "watch"]);

function buildInsight(item: CryptoHeadline): string {
  if (item.category === "security") {
    return "Security alert — verify contract & protocol status before acting. Never connect a wallet from a news link.";
  }
  if (item.impact === "high") {
    return "High-impact catalyst — watch liquidity, volatility, and risk before acting.";
  }
  if (item.category === "macro") {
    return "Macro/policy headline — track cross-asset liquidity and BTC/SOL beta.";
  }
  if (item.impact === "medium") {
    return "Notable crypto headline — useful context for Hera briefs and SynScan checks.";
  }
  return "Background intel — track for narrative shift, not an immediate trade signal.";
}

export async function handleWireNews(
  req: IncomingMessage,
  res: ServerResponse,
  env: Env,
): Promise<void> {
  if (req.method !== "GET") {
    res.statusCode = 405;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ error: "method_not_allowed" }));
    return;
  }

  const parsed = new URL(req.url ?? "/api/wire/news", "http://localhost");
  const category = (parsed.searchParams.get("category") || "all").toLowerCase();
  const impact = (parsed.searchParams.get("impact") || "all").toLowerCase();
  const limitRaw = Number(parsed.searchParams.get("limit") || 40);
  const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(48, Math.floor(limitRaw))) : 40;

  try {
    const all = await fetchCryptoHeadlines(fetch, env);
    const filtered = all
      .filter((item) => {
        if (category !== "all" && VALID_CATEGORIES.has(category as NewsCategory) && item.category !== category) {
          return false;
        }
        if (impact !== "all" && VALID_IMPACTS.has(impact as NewsImpact) && item.impact !== impact) {
          return false;
        }
        return true;
      })
      .slice(0, limit)
      .map((item) => ({
        id: item.id,
        title: item.title,
        url: item.url,
        source: item.source,
        publishedAt: item.publishedAt ? Date.parse(item.publishedAt) : 0,
        publishedAtIso: item.publishedAt,
        body: item.body,
        category: item.category,
        categories: [item.category],
        impact: item.impact,
        freshness: item.freshness,
        imageUrl: item.imageUrl ?? null,
        insight: buildInsight(item),
      }));

    res.statusCode = 200;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "public, max-age=60, s-maxage=90, stale-while-revalidate=300");
    res.end(
      JSON.stringify({
        ok: true,
        generatedAt: new Date().toISOString(),
        count: filtered.length,
        available: filtered.length > 0,
        items: filtered,
        attributionNotice: "Headlines & excerpts attributed to original publishers; links open external sites.",
      }),
    );
  } catch {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        ok: false,
        generatedAt: new Date().toISOString(),
        count: 0,
        available: false,
        items: [],
        error: "news_feed_unavailable",
      }),
    );
  }
}

export function configureWireNewsApi(server: ViteDevServer, env: Env) {
  useApiRoute(server, "/api/wire/news", async (req, res, next) => {
    if (req.method !== "GET") {
      next();
      return;
    }
    await handleWireNews(req, res, env);
  });
}

type ServerlessRequest = IncomingMessage;
type ServerlessResponse = ServerResponse;

export default async function handler(req: ServerlessRequest, res: ServerlessResponse) {
  await handleWireNews(req, res, process.env);
}
