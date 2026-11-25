import { useEffect, useState } from "react";
import { fetchPollForPost, votePoll, type CommunityPoll } from "../services/communitySocial";

export function PollCard({
  postId,
  onError,
}: {
  postId: string;
  onError?: (message: string) => void;
}) {
  const [poll, setPoll] = useState<CommunityPoll | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetchPollForPost(postId).then(
      (p) => {
        if (!cancelled) setPoll(p);
      },
      (err: unknown) => {
        if (!cancelled) onError?.(err instanceof Error ? err.message : "Could not load poll.");
      },
    );
    return () => {
      cancelled = true;
    };
  }, [postId, onError]);

  if (!poll) return null;

  const vote = async (optionId: string) => {
    setBusy(true);
    try {
      await votePoll(poll.id, optionId);
      setPoll(await fetchPollForPost(postId));
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not vote.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="cx-poll">
      <strong className="cx-poll__q">{poll.question}</strong>
      <ul className="cx-poll__options">
        {poll.options.map((o) => {
          const pct = poll.totalVotes ? Math.round((o.voteCount / poll.totalVotes) * 100) : 0;
          const mine = poll.myOptionId === o.id;
          return (
            <li key={o.id}>
              <button
                type="button"
                className={mine ? "is-on" : undefined}
                disabled={busy}
                onClick={() => void vote(o.id)}
              >
                <span>{o.label}</span>
                <span className="cx-muted">
                  {pct}% · {o.voteCount}
                </span>
                <span className="cx-poll__bar" style={{ width: `${pct}%` }} aria-hidden />
              </button>
            </li>
          );
        })}
      </ul>
      <p className="cx-muted">{poll.totalVotes} vote{poll.totalVotes === 1 ? "" : "s"}</p>
    </div>
  );
}
