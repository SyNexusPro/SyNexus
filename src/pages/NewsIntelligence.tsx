import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useAppIsActive } from "../hooks/useAppIsActive";
import {
  fetchCryptoNewsIntel,
  formatNewsTime,
  type CryptoNewsItem,
  type NewsCategory,
} from "../lib/cryptoNews";
import { formatHeraDataAsOf } from "../lib/hera/formatLiveStamp";

type ImpactFilter = "all" | "high" | "medium" | "watch";
type CategoryFilter = "all" | NewsCategory;
type SortMode = "newest" | "impact";

const IMPACT_RANK: Record<CryptoNewsItem["impact"], number> = {
  high: 3,
  medium: 2,
  watch: 1,
};

export function NewsIntelligence() {
  const appActive = useAppIsActive();
  const [items, setItems] = useState<CryptoNewsItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [impactFilter, setImpactFilter] = useState<ImpactFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("all");
  const [sortMode, setSortMode] = useState<SortMode>("newest");
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchCryptoNewsIntel(48);
      setItems(rows);
      setUpdatedAt(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load news.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!appActive) return;
    void load();
    const timer = window.setInterval(() => void load(), 120_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [appActive, load]);

  const visible = useMemo(() => {
    const filtered = items.filter((item) => {
      if (categoryFilter !== "all" && item.category !== categoryFilter) return false;
      if (impactFilter !== "all" && item.impact !== impactFilter) return false;
      return true;
    });
    if (sortMode === "impact") {
      return [...filtered].sort(
        (a, b) => IMPACT_RANK[b.impact] - IMPACT_RANK[a.impact] || b.publishedAt - a.publishedAt,
      );
    }
    return [...filtered].sort((a, b) => b.publishedAt - a.publishedAt);
  }, [items, categoryFilter, impactFilter, sortMode]);

  return (
    <div className="page news-page">
      <section className="news-page__hero marketing-panel">
        <p className="news-page__eyebrow">News Intelligence · The Wire</p>
        <h1 className="news-page__title">Crypto, security, macro &amp; world news</h1>
        <p className="news-page__lede">
          Deduplicated, spam-filtered headlines across Solana, Bitcoin, Ethereum, security alerts, macro, and
          world events — attributed to original publishers. Not financial advice.
        </p>
        <div className="news-page__meta-bar" style={{ display: "flex", gap: "0.75rem", flexWrap: "wrap", alignItems: "center" }}>
          {updatedAt ? (
            <p className="news-page__updated" style={{ margin: 0 }}>Updated {formatHeraDataAsOf(updatedAt)}</p>
          ) : null}
          <button
            type="button"
            className="news-page__filter"
            onClick={() => void load()}
            disabled={loading}
          >
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
      </section>

      <div className="news-page__filters" role="toolbar" aria-label="Filter by category">
        {(
          [
            ["all", "All beats"],
            ["crypto", "Crypto"],
            ["security", "Security"],
            ["macro", "Macro"],
            ["world", "World"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`news-page__filter${categoryFilter === id ? " is-active" : ""}`}
            onClick={() => setCategoryFilter(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="news-page__filters" role="toolbar" aria-label="Filter by impact and sort">
        {(
          [
            ["all", "All impact"],
            ["high", "High impact"],
            ["medium", "Market"],
            ["watch", "Watch"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`news-page__filter${impactFilter === id ? " is-active" : ""}`}
            onClick={() => setImpactFilter(id)}
          >
            {label}
          </button>
        ))}
        <button
          type="button"
          className={`news-page__filter${sortMode === "newest" ? " is-active" : ""}`}
          onClick={() => setSortMode("newest")}
        >
          Sort: Newest
        </button>
        <button
          type="button"
          className={`news-page__filter${sortMode === "impact" ? " is-active" : ""}`}
          onClick={() => setSortMode("impact")}
        >
          Sort: Impact
        </button>
      </div>

      {loading && items.length === 0 ? <p className="news-page__status">Loading live wire…</p> : null}
      {error ? <p className="news-page__status news-page__status--error">{error}</p> : null}

      <ul className="news-page__list">
        {visible.map((item) => (
          <li key={item.id}>
            <article className="news-card marketing-panel">
              <div className="news-card__meta">
                <span className={`news-card__impact news-card__impact--${item.impact}`}>
                  {item.impact === "high"
                    ? "High impact"
                    : item.impact === "medium"
                      ? "Market insight"
                      : "Watch"}
                </span>
                <span className="news-card__source">{item.source}</span>
                {item.freshness === "FRESH" ? (
                  <span className="news-card__freshness">Fresh</span>
                ) : item.freshness === "STALE" ? (
                  <span className="news-card__freshness">Older</span>
                ) : null}
                {item.publishedAt > 0 ? (
                  <time dateTime={new Date(item.publishedAt).toISOString()}>
                    {formatNewsTime(item.publishedAt)}
                  </time>
                ) : (
                  <span>Time unavailable</span>
                )}
              </div>
              <h2 className="news-card__title">
                <a href={item.url} target="_blank" rel="noopener noreferrer">
                  {item.title}
                </a>
              </h2>
              {item.imageUrl ? (
                <img
                  src={item.imageUrl}
                  alt=""
                  loading="lazy"
                  style={{ width: "100%", maxHeight: "200px", objectFit: "cover", borderRadius: "8px", marginBottom: "0.5rem" }}
                />
              ) : null}
              {item.body ? <p className="news-card__body">{item.body}</p> : null}
              <p className="news-card__insight">{item.insight}</p>
              {item.categories.length ? (
                <p className="news-card__tags">{item.categories.slice(0, 4).join(" · ")}</p>
              ) : null}
            </article>
          </li>
        ))}
      </ul>

      {!loading && !error && visible.length === 0 ? (
        <p className="news-page__status">No headlines in this filter right now.</p>
      ) : null}

      <section className="news-page__aside marketing-panel">
        <h2>Also in SyNexus</h2>
        <p>
          <Link to="/markets">Markets board</Link> for crypto, stocks, and forex ·{" "}
          <Link to="/blog">SyNexus Journal</Link> for deeper educational guides · ask Hera to brief any
          headline.
        </p>
      </section>
    </div>
  );
}
