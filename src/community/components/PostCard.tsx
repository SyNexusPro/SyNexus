import { useState } from "react";
import { timeAgo, type CommunityPost } from "../services/communityFeed";
import { Avatar } from "./Avatar";
import { Icon } from "./Icon";
import { HeraWirePanel } from "./HeraWirePanel";
import { PollCard } from "./PollCard";
import { ReplyThread } from "./ReplyThread";
import { blockUser, reportPost, type ReportReason } from "../services/communityModeration";
import { mentionsHera } from "../services/wireHera";

export function PostCard({
  post,
  mine,
  myId,
  canInteract,
  onToggleLike,
  onToggleBookmark,
  onToggleRepost,
  onQuote,
  onDelete,
  onOpenAuthor,
  onOpenHashtag,
  onError,
}: {
  post: CommunityPost;
  mine: boolean;
  myId: string | null;
  canInteract: boolean;
  onToggleLike: () => void;
  onToggleBookmark: () => void;
  onToggleRepost: () => void;
  onQuote: () => void;
  onDelete: () => void;
  onOpenAuthor?: (userId: string) => void;
  onOpenHashtag?: (tag: string) => void;
  onError?: (message: string) => void;
}) {
  const [showReplies, setShowReplies] = useState(false);
  const [commentCount, setCommentCount] = useState(post.commentCount);
  const [modOpen, setModOpen] = useState(false);
  const hasLink = /https?:\/\//i.test(post.body);

  const report = async (reason: ReportReason) => {
    try {
      await reportPost({
        postId: post.fromWire ? null : post.id,
        targetUserId: post.fromWire ? null : post.authorId,
        reason,
        detail: post.fromWire ? `Wire desk item ${post.id}: ${post.body.slice(0, 200)}` : undefined,
      });
      setModOpen(false);
      onError?.("Report submitted to Hera Shield / staff.");
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not report.");
    }
  };

  const block = async () => {
    if (post.fromWire) return;
    try {
      await blockUser(post.authorId);
      setModOpen(false);
      onError?.("Member blocked.");
    } catch (err) {
      onError?.(err instanceof Error ? err.message : "Could not block member.");
    }
  };

  return (
    <article className="cx-post">
      <header className="cx-post__head">
        <button
          type="button"
          className="cx-post__avatar-btn"
          onClick={() => (post.fromWire ? undefined : onOpenAuthor?.(post.authorId))}
          disabled={Boolean(post.fromWire)}
          aria-label={`Open ${post.authorName} profile`}
        >
          <Avatar name={post.authorName} src={post.authorAvatar} />
        </button>
        <div className="cx-post__who">
          <strong>{post.authorName}</strong>
          <span className="cx-verified" aria-label="Verified member">
            ✓
          </span>
          <span className="cx-muted">
            {post.authorHandle ? `@${post.authorHandle} · ` : ""}
            {timeAgo(post.createdAt)}
          </span>
        </div>
        {mine ? (
          <button type="button" className="cx-post__more" onClick={onDelete} aria-label="Delete post">
            ✕
          </button>
        ) : (
          <button
            type="button"
            className="cx-post__more"
            onClick={() => setModOpen((v) => !v)}
            aria-label="Report or block"
            aria-expanded={modOpen}
          >
            ···
          </button>
        )}
      </header>
      {modOpen && !mine ? (
        <div className="cx-mod-menu">
          <button type="button" onClick={() => void report("phishing")}>
            Report phishing
          </button>
          <button type="button" onClick={() => void report("scam_promo")}>
            Report scam promo
          </button>
          <button type="button" onClick={() => void report("adult")}>
            Report adult content
          </button>
          <button type="button" onClick={() => void report("spam")}>
            Report spam
          </button>
          {!post.fromWire ? (
            <button type="button" onClick={() => void block()}>
              Block member
            </button>
          ) : null}
        </div>
      ) : null}
      {post.quoteOfId ? <p className="cx-post__quote-label">Quoted a post</p> : null}
      {post.body ? <p className="cx-post__body">{post.body}</p> : null}
      {post.mediaUrl ? (
        <div className="cx-post__media">
          {post.mediaKind === "video" ? (
            <video src={post.mediaUrl} controls playsInline preload="metadata" />
          ) : (
            <img src={post.mediaUrl} alt="" loading="lazy" />
          )}
        </div>
      ) : null}
      {!post.fromWire ? <PollCard postId={post.id} onError={onError} /> : null}
      <HeraWirePanel
        post={post}
        canAsk={canInteract}
        seedQuestion={mentionsHera(post.body) ? post.body : undefined}
        onError={onError}
      />
      {post.tags.length ? (
        <div className="cx-post__tags">
          {post.fromWire ? <span className="cx-post__wire-tag">Olympus News</span> : null}
          {post.tags.map((t) => (
            <button key={t} type="button" className="cx-tag-btn" onClick={() => onOpenHashtag?.(t)}>
              #{t}
            </button>
          ))}
        </div>
      ) : post.fromWire ? (
        <div className="cx-post__tags">
          <span className="cx-post__wire-tag">Olympus News</span>
        </div>
      ) : null}
      {post.sourceUrl && /^https:\/\//i.test(post.sourceUrl) ? (
        <p className="cx-post__source">
          <a
            href={post.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "#FFFFFF", textDecoration: "underline", marginRight: "0.5rem" }}
          >
            Original source ↗
          </a>
          <span>Open carefully — never connect your wallet from a news link.</span>
        </p>
      ) : null}
      {hasLink && !post.sourceUrl ? (
        <p className="cx-post__scan">
          ⚠ Links are not scanned yet. Never connect your wallet to unknown sites.
        </p>
      ) : null}
      {post.fromWire ? null : (
        <footer className="cx-post__actions">
          <button
            type="button"
            onClick={() => setShowReplies((v) => !v)}
            aria-expanded={showReplies}
          >
            <Icon>
              <path d="M4 5h16v11H9l-5 4V5z" />
            </Icon>
            {commentCount}
          </button>
          <button
            type="button"
            className={post.repostedByMe ? "is-on" : undefined}
            onClick={onToggleRepost}
            aria-pressed={post.repostedByMe}
          >
            <Icon>
              <path d="M7 7h10v3l4-4-4-4v3H5v6h2V7zm10 10H7v-3l-4 4 4 4v-3h12v-6h-2v4z" />
            </Icon>
            {post.repostCount}
          </button>
          <button type="button" onClick={onQuote}>
            <Icon>
              <path d="M7 7h5v5H9.5A2.5 2.5 0 017 9.5V7zm7 0h5v5h-2.5A2.5 2.5 0 0114 9.5V7z" />
            </Icon>
            Quote
          </button>
          <button
            type="button"
            className={post.likedByMe ? "is-on" : undefined}
            onClick={onToggleLike}
            aria-pressed={post.likedByMe}
          >
            <Icon>
              <path d="M12 20s-7-4.4-7-10a4 4 0 017-2.6A4 4 0 0119 10c0 5.6-7 10-7 10z" />
            </Icon>
            {post.likeCount}
          </button>
          <button
            type="button"
            className={post.bookmarkedByMe ? "is-on" : undefined}
            onClick={onToggleBookmark}
            aria-pressed={post.bookmarkedByMe}
          >
            <Icon>
              <path d="M6 3h12v18l-6-4-6 4V3z" />
            </Icon>
            {post.bookmarkedByMe ? "Saved" : "Save"}
          </button>
        </footer>
      )}
      {showReplies && !post.fromWire ? (
        <ReplyThread
          postId={post.id}
          myId={myId}
          canReply={canInteract}
          onCountChange={(delta) => setCommentCount((c) => Math.max(0, c + delta))}
          onError={onError}
        />
      ) : null}
    </article>
  );
}
