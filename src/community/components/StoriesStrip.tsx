import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  createStory,
  markStoryViewed,
  type CommunityStory,
} from "../services/communityFeed";
import { uploadCommunityMedia } from "../services/communityMedia";

type Props = {
  stories: CommunityStory[];
  myId: string | null;
  canPost: boolean;
  onChanged: () => void;
  onError: (message: string) => void;
};

function Avatar({ name, src }: { name: string; src: string | null }) {
  if (src) return <img className="cx-story__avatar" src={src} alt="" loading="lazy" />;
  return (
    <span className="cx-story__avatar cx-story__avatar--initial" aria-hidden>
      {name.trim().charAt(0).toUpperCase() || "S"}
    </span>
  );
}

type StoryGroup = {
  authorId: string;
  authorName: string;
  authorAvatar: string | null;
  items: CommunityStory[];
  unseen: boolean;
};

function groupStories(stories: CommunityStory[], myId: string | null): StoryGroup[] {
  const map = new Map<string, StoryGroup>();
  for (const story of stories) {
    const existing = map.get(story.authorId);
    if (existing) {
      existing.items.push(story);
      if (!story.viewedByMe && story.authorId !== myId) existing.unseen = true;
      continue;
    }
    map.set(story.authorId, {
      authorId: story.authorId,
      authorName: story.authorName,
      authorAvatar: story.authorAvatar,
      items: [story],
      unseen: !story.viewedByMe && story.authorId !== myId,
    });
  }
  const groups = Array.from(map.values()).map((g) => ({
    ...g,
    items: [...g.items].sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)),
  }));
  groups.sort((a, b) => {
    if (a.authorId === myId) return -1;
    if (b.authorId === myId) return 1;
    if (a.unseen !== b.unseen) return a.unseen ? -1 : 1;
    return Date.parse(b.items[b.items.length - 1]?.createdAt ?? 0) - Date.parse(a.items[a.items.length - 1]?.createdAt ?? 0);
  });
  return groups;
}

export function StoriesStrip({ stories, myId, canPost, onChanged, onError }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [viewer, setViewer] = useState<{ groupIndex: number; itemIndex: number } | null>(null);

  const groups = useMemo(() => groupStories(stories, myId), [stories, myId]);
  const active = viewer ? groups[viewer.groupIndex]?.items[viewer.itemIndex] ?? null : null;

  useEffect(() => {
    if (!active) return;
    void markStoryViewed(active.id).catch(() => undefined);
  }, [active]);

  useEffect(() => {
    if (!active || active.mediaKind !== "image") return;
    const timer = window.setTimeout(() => {
      setViewer((current) => {
        if (!current) return null;
        const group = groups[current.groupIndex];
        if (!group) return null;
        const nextItem = current.itemIndex + 1;
        if (nextItem < group.items.length) return { groupIndex: current.groupIndex, itemIndex: nextItem };
        const nextGroup = current.groupIndex + 1;
        if (nextGroup < groups.length) return { groupIndex: nextGroup, itemIndex: 0 };
        return null;
      });
    }, 5200);
    return () => window.clearTimeout(timer);
  }, [active, groups]);

  const advance = (delta: number) => {
    if (!viewer) return;
    const group = groups[viewer.groupIndex];
    if (!group) {
      setViewer(null);
      return;
    }
    const nextItem = viewer.itemIndex + delta;
    if (nextItem >= 0 && nextItem < group.items.length) {
      setViewer({ groupIndex: viewer.groupIndex, itemIndex: nextItem });
      return;
    }
    const nextGroup = viewer.groupIndex + delta;
    if (nextGroup >= 0 && nextGroup < groups.length) {
      const target = groups[nextGroup];
      setViewer({
        groupIndex: nextGroup,
        itemIndex: delta > 0 ? 0 : Math.max(0, target.items.length - 1),
      });
      return;
    }
    setViewer(null);
  };

  const onPick = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setUploading(true);
    try {
      const media = await uploadCommunityMedia(file);
      await createStory(media);
      onChanged();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Could not add your Story.");
    } finally {
      setUploading(false);
    }
  };

  return (
    <>
      <section className="cx-stories" aria-label="Stories">
        <div className="cx-stories__rail">
          {canPost ? (
            <button
              type="button"
              className="cx-story cx-story--add"
              disabled={uploading}
              onClick={() => fileRef.current?.click()}
            >
              <span className="cx-story__ring">
                <span className="cx-story__avatar cx-story__avatar--add" aria-hidden>
                  {uploading ? "…" : "+"}
                </span>
              </span>
              <span className="cx-story__label">{uploading ? "Uploading" : "Your story"}</span>
            </button>
          ) : null}
          {groups.map((group, groupIndex) => (
            <button
              key={group.authorId}
              type="button"
              className={`cx-story${group.unseen ? " is-unseen" : ""}${group.authorId === myId ? " is-mine" : ""}`}
              onClick={() => setViewer({ groupIndex, itemIndex: 0 })}
            >
              <span className="cx-story__ring">
                <Avatar name={group.authorName} src={group.authorAvatar} />
              </span>
              <span className="cx-story__label">
                {group.authorId === myId ? "You" : group.authorName.split(" ")[0] || group.authorName}
              </span>
            </button>
          ))}
          {!groups.length && !canPost ? (
            <p className="cx-stories__empty">Stories show up here for 24 hours.</p>
          ) : null}
        </div>
        <input
          ref={fileRef}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
          hidden
          onChange={(e) => void onPick(e)}
        />
      </section>

      {active && viewer ? (
        <div className="cx-story-viewer" role="dialog" aria-modal="true" aria-label="Story">
          <button type="button" className="cx-story-viewer__hit cx-story-viewer__hit--prev" aria-label="Previous" onClick={() => advance(-1)} />
          <button type="button" className="cx-story-viewer__hit cx-story-viewer__hit--next" aria-label="Next" onClick={() => advance(1)} />
          <div className="cx-story-viewer__frame">
            <div className="cx-story-viewer__progress" aria-hidden>
              {groups[viewer.groupIndex]?.items.map((item, index) => (
                <span key={item.id} className={index <= viewer.itemIndex ? "is-on" : undefined} />
              ))}
            </div>
            <header className="cx-story-viewer__head">
              <Avatar name={active.authorName} src={active.authorAvatar} />
              <div>
                <strong>{active.authorName}</strong>
                <span>{active.authorHandle ? `@${active.authorHandle}` : "Story"}</span>
              </div>
              <button
                type="button"
                className="cx-story-viewer__close"
                onClick={() => {
                  setViewer(null);
                  onChanged();
                }}
                aria-label="Close"
              >
                ✕
              </button>
            </header>
            {active.mediaKind === "video" ? (
              <video
                className="cx-story-viewer__media"
                src={active.mediaUrl}
                autoPlay
                playsInline
                controls
                onEnded={() => advance(1)}
              />
            ) : (
              <img className="cx-story-viewer__media" src={active.mediaUrl} alt="" />
            )}
            {active.caption ? <p className="cx-story-viewer__caption">{active.caption}</p> : null}
          </div>
        </div>
      ) : null}
    </>
  );
}
