import { THE_WIRE_NAME } from "../../config/community";
import type { CommunityPost, LiveQuote } from "../services/communityFeed";
import { formatCount } from "../utils/format";
import { Icon } from "./Icon";
import { LiveMarkets } from "./LiveMarkets";

export function CommunityRail({
  showMarkets,
  quotes,
  quotesError,
  memberCount,
  activityPosts,
  showActivity,
  feedLoading,
  feedError,
}: {
  showMarkets: boolean;
  quotes: LiveQuote[];
  quotesError: string | null;
  memberCount: number | null;
  activityPosts: CommunityPost[];
  showActivity: boolean;
  feedLoading: boolean;
  feedError: string | null;
}) {
  return (
    <aside className="cx-rail">
      {showMarkets ? <LiveMarkets quotes={quotes} error={quotesError} /> : null}
      <section className="cx-panel">
        <h2 className="cx-panel__title">Global Community</h2>
        <p className="cx-members">
          <strong>{memberCount != null ? formatCount(memberCount) : "—"}</strong>
          <span>{memberCount != null ? "Members" : "Member count unavailable"}</span>
        </p>
      </section>
      {showActivity && !feedLoading && !feedError && activityPosts.length ? (
        <section className="cx-panel">
          <h2 className="cx-panel__title">On {THE_WIRE_NAME}</h2>
          <ul className="cx-activity">
            {activityPosts.slice(0, 3).map((post) => (
              <li key={post.id}>
                <strong>{post.authorName}</strong>
                <p>{post.body || (post.mediaUrl ? "Shared media" : "")}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : showActivity && !feedLoading && !feedError ? (
        <section className="cx-panel">
          <h2 className="cx-panel__title">On {THE_WIRE_NAME}</h2>
          <p className="cx-muted">No updates on The Wire yet.</p>
        </section>
      ) : null}
      <section className="cx-panel cx-shield">
        <span className="cx-shield__icon" aria-hidden>
          <Icon>
            <path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6l8-3z" />
          </Icon>
        </span>
        <div>
          <strong>Protected by Hera Shield</strong>
          <p className="cx-muted">
            Server-side content + advisory Solana risk scans. Advisory only — nothing is certified safe.
          </p>
        </div>
      </section>
    </aside>
  );
}
