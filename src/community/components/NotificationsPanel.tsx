import { useEffect, useState } from "react";
import { timeAgo } from "../services/communityFeed";
import {
  fetchNotifications,
  markNotificationsRead,
  type CommunityNotification,
} from "../services/communitySocial";

function labelFor(n: CommunityNotification): string {
  switch (n.kind) {
    case "like":
      return "liked your post";
    case "reply":
      return "replied to your post";
    case "follow":
      return "followed you";
    case "repost":
      return "reposted your post";
    case "quote":
      return "quoted your post";
    case "mention":
      return "mentioned you";
    default:
      return "interacted";
  }
}

export function NotificationsPanel({ onError }: { onError?: (message: string) => void }) {
  const [items, setItems] = useState<CommunityNotification[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    void fetchNotifications()
      .then(async (rows) => {
        if (cancelled) return;
        setItems(rows);
        setLoading(false);
        const unread = rows.filter((r) => !r.readAt).map((r) => r.id);
        if (unread.length) {
          await markNotificationsRead(unread);
          if (!cancelled) {
            setItems((prev) => prev.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })));
          }
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setLoading(false);
        onError?.(err instanceof Error ? err.message : "Could not load notifications.");
      });
    return () => {
      cancelled = true;
    };
  }, [onError]);

  if (loading) return <p className="cx-muted">Loading notifications…</p>;
  if (!items.length) {
    return (
      <div className="cx-empty">
        <p>No notifications yet. Likes, replies, follows, and reposts land here.</p>
      </div>
    );
  }

  return (
    <ul className="cx-notes">
      {items.map((n) => (
        <li key={n.id} className={n.readAt ? undefined : "is-unread"}>
          <strong>{n.actorName}</strong> {labelFor(n)}
          {n.body ? <p className="cx-muted">{n.body}</p> : null}
          <span className="cx-muted">{timeAgo(n.createdAt)}</span>
        </li>
      ))}
    </ul>
  );
}
