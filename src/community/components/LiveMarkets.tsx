import type { LiveQuote } from "../services/communityFeed";
import { formatPrice } from "../utils/format";

export function LiveMarkets({ quotes, error }: { quotes: LiveQuote[]; error: string | null }) {
  return (
    <section className="cx-panel">
      <h2 className="cx-panel__title">
        <span className="cx-live-dot" aria-hidden /> Live Markets
      </h2>
      {quotes.length ? (
        <ul className="cx-markets">
          {quotes.map((q) => (
            <li key={q.symbol}>
              <span className="cx-markets__sym">{q.symbol}</span>
              <span className="cx-markets__price">{formatPrice(q.price)}</span>
              <span className={`cx-markets__chg${(q.changePct ?? 0) < 0 ? " is-down" : ""}`}>
                {q.changePct == null ? "—" : `${q.changePct > 0 ? "+" : ""}${q.changePct.toFixed(1)}%`}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cx-muted">{error ? "Market data unavailable" : "Loading prices…"}</p>
      )}
    </section>
  );
}
