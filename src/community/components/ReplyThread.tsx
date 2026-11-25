import { useEffect, useState } from "react";
import { timeAgo } from "../services/communityFeed";
import {
  createComment,
  deleteComment,
  fetchComments,
  type CommunityComment,
} from "../services/communitySocial";
import { scanWithHeraShield } from "../services/heraShieldClient";
import { Avatar } from "./Avatar";

export function ReplyThread({
  postId,
  myId,
  canReply,
  onCountChange,
  onError,
}: {
  postId: string;
  myId: string | null;
  canReply: boolean;
  onCountChange?: (delta: number) => void;
  onError?: (message: string) => void;
}) {
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [posting, setPosting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    void fetchComments(postId).then(
      (rows) => {
        if (!cancelled) {
          setComments(rows);
          setLoading(false);
        }
      },
      (err: unknown) => {
        if (!cancelled) {
          setLoading(false);
          onError?.(err instanceof Error ? err.message : "Could not load replies.");
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [postId, onError]);

  const submit = async () => {
    setPosting(true);
    try {
      const shield = await scanWithHeraShield({
        body: draft,
        scanProjects: false,
      });
      if (shield.content.verdict === "block") {
        throw new Error(shield.content.findings[0]?.detail || "Hera Shield blocked this reply.");
      }
      await createComment(postId, draft);
      setDraft("");
      const rows = await fetchComments(postId);
      setComments(rows);
      onCountChange?.(1);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not post reply.");
    } finally {
      setPosting(false);
    }
  };

  const remove = async (comment: CommunityComment) => {
    try {
      await deleteComment(comment.id);
      setComments((prev) => prev.filter((c) => c.id !== comment.id));
      onCountChange?.(-1);
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not delete reply.");
    }
  };

  return (
    <div className="cx-replies">
      {loading ? <p className="cx-muted">Loading replies…</p> : null}
      {!loading && !comments.length ? <p className="cx-muted">No replies yet.</p> : null}
      <ul className="cx-replies__list">
        {comments.map((c) => (
          <li key={c.id} className="cx-reply">
            <Avatar name={c.authorName} src={c.authorAvatar} />
            <div className="cx-reply__body">
              <header>
                <strong>{c.authorName}</strong>
                <span className="cx-muted">
                  {c.authorHandle ? `@${c.authorHandle} · ` : ""}
                  {timeAgo(c.createdAt)}
                </span>
                {c.authorId === myId ? (
                  <button type="button" className="cx-post__more" onClick={() => void remove(c)} aria-label="Delete reply">
                    ✕
                  </button>
                ) : null}
              </header>
              <p>{c.body}</p>
            </div>
          </li>
        ))}
      </ul>
      {canReply ? (
        <div className="cx-replies__composer">
          <textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            maxLength={1000}
            rows={2}
            placeholder="Reply on The Wire…"
            aria-label="Write a reply"
          />
          <button
            type="button"
            className="cx-btn"
            disabled={posting || !draft.trim()}
            onClick={() => void submit()}
          >
            {posting ? "Posting…" : "Reply"}
          </button>
        </div>
      ) : null}
    </div>
  );
}
