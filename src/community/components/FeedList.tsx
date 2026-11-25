import { THE_WIRE_EMPTY } from "../../config/community";
import type { CommunityPost } from "../services/communityFeed";
import type { CommunitySection } from "../types";
import { PostCard } from "./PostCard";

export function FeedList({
  posts,
  feedLoading,
  feedError,
  section,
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
  posts: CommunityPost[];
  feedLoading: boolean;
  feedError: string | null;
  section: CommunitySection;
  myId: string | null;
  canInteract: boolean;
  onToggleLike: (post: CommunityPost) => void;
  onToggleBookmark: (post: CommunityPost) => void;
  onToggleRepost: (post: CommunityPost) => void;
  onQuote: (post: CommunityPost) => void;
  onDelete: (post: CommunityPost) => void;
  onOpenAuthor?: (userId: string) => void;
  onOpenHashtag?: (tag: string) => void;
  onError?: (message: string) => void;
}) {
  return (
    <div className="cx-feed" aria-busy={feedLoading}>
      {feedLoading ? (
        <>
          <div className="community__skeleton" />
          <div className="community__skeleton" />
        </>
      ) : feedError ? (
        <p className="cx-error">{feedError}</p>
      ) : posts.length ? (
        posts.map((post) => (
          <PostCard
            key={post.id}
            post={post}
            mine={post.authorId === myId}
            myId={myId}
            canInteract={canInteract}
            onToggleLike={() => onToggleLike(post)}
            onToggleBookmark={() => onToggleBookmark(post)}
            onToggleRepost={() => onToggleRepost(post)}
            onQuote={() => onQuote(post)}
            onDelete={() => onDelete(post)}
            onOpenAuthor={onOpenAuthor}
            onOpenHashtag={onOpenHashtag}
            onError={onError}
          />
        ))
      ) : (
        <div className="cx-empty">
          <span className="community__sentinel" aria-hidden>
            ◈
          </span>
          <p>
            {section === "bookmarks"
              ? "Nothing saved yet. Tap Save on any post."
              : section === "profile"
                ? "You haven't posted yet."
                : section === "notifications"
                  ? "No notifications yet."
                  : THE_WIRE_EMPTY}
          </p>
        </div>
      )}
    </div>
  );
}
