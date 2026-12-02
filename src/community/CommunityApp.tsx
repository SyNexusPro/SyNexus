import { useCallback, useEffect, useMemo, useState, type ChangeEvent, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CommunityHero } from "./CommunityHero";
import { CommunityNav } from "./components/CommunityNav";
import { CommunityRail } from "./components/CommunityRail";
import { CommunitySearch } from "./components/CommunitySearch";
import { Composer, type ComposerDraftMedia } from "./components/Composer";
import { FeedList } from "./components/FeedList";
import { ForgeStudio } from "./components/ForgeStudio";
import { LiveMarkets } from "./components/LiveMarkets";
import { NotificationsPanel } from "./components/NotificationsPanel";
import { ProfilePanel } from "./components/ProfilePanel";
import { StaffModPanel } from "./components/StaffModPanel";
import { StoriesStrip } from "./components/StoriesStrip";
import { TitanLens } from "./components/TitanLens";
import { COMMUNITY_NAV } from "./nav";
import {
  acceptGuidelines,
  createPost,
  createPostWithId,
  deletePost,
  fetchFeed,
  fetchLiveQuotes,
  fetchMemberCount,
  fetchRooms,
  fetchStories,
  hasAcceptedGuidelines,
  setBookmarked,
  setLiked,
  setRoomMembership,
  type CommunityPost,
  type CommunityRoom,
  type CommunityStory,
  type FeedFilter,
  type LiveQuote,
} from "./services/communityFeed";
import { uploadCommunityMedia } from "./services/communityMedia";
import {
  createPostPoll,
  createQuotePost,
  decorateSocialFlags,
  setReposted,
} from "./services/communitySocial";
import { scanWithHeraShield } from "./services/heraShieldClient";
import { THE_WIRE_NAME } from "../config/community";
import { supabase } from "../lib/supabaseClient";
import type { CommunitySection } from "./types";

const COMMUNITY_SECTIONS = new Set<CommunitySection>([
  "home",
  "explore",
  "following",
  "communities",
  "notifications",
  "messages",
  "bookmarks",
  "markets",
  "forge",
  "lens",
  "learn",
  "profile",
]);

function sectionFromSearch(raw: string | null): CommunitySection {
  const value = raw?.trim().toLowerCase();
  if (value && COMMUNITY_SECTIONS.has(value as CommunitySection)) {
    return value as CommunitySection;
  }
  return "home";
}

export function CommunityApp({ owner }: { owner: boolean }) {
  const [searchParams] = useSearchParams();
  const [section, setSection] = useState<CommunitySection>(() => sectionFromSearch(searchParams.get("section")));
  const [roomFilter, setRoomFilter] = useState<CommunityRoom | null>(null);
  const [hashtag, setHashtag] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string | null>(null);
  const [profileUserId, setProfileUserId] = useState<string | undefined>(undefined);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [feedLoading, setFeedLoading] = useState(true);
  const [feedError, setFeedError] = useState<string | null>(null);
  const [rooms, setRooms] = useState<CommunityRoom[]>([]);
  const [quotes, setQuotes] = useState<LiveQuote[]>([]);
  const [quotesError, setQuotesError] = useState<string | null>(null);
  const [memberCount, setMemberCount] = useState<number | null>(null);
  const [myId, setMyId] = useState<string | null>(null);
  const [guidelinesOk, setGuidelinesOk] = useState<boolean | null>(null);
  const [draft, setDraft] = useState("");
  const [draftRoom, setDraftRoom] = useState<string>("");
  const [draftMedia, setDraftMedia] = useState<ComposerDraftMedia | null>(null);
  const [quoteOf, setQuoteOf] = useState<{ id: string; preview: string } | null>(null);
  const [pollEnabled, setPollEnabled] = useState(false);
  const [pollQuestion, setPollQuestion] = useState("");
  const [pollOptions, setPollOptions] = useState<[string, string, string, string]>(["", "", "", ""]);
  const [posting, setPosting] = useState(false);
  const [composerError, setComposerError] = useState<string | null>(null);
  const [stories, setStories] = useState<CommunityStory[]>([]);

  useEffect(() => {
    setSection(sectionFromSearch(searchParams.get("section")));
  }, [searchParams]);

  const filter: FeedFilter | null = useMemo(() => {
    if (hashtag) return { kind: "hashtag", tag: hashtag };
    if (searchQuery) return { kind: "search", query: searchQuery };
    if (roomFilter) return { kind: "room", communityId: roomFilter.id };
    if (section === "home") return { kind: "latest" };
    if (section === "explore") return { kind: "top" };
    if (section === "following") return { kind: "following" };
    if (section === "bookmarks") return { kind: "bookmarks" };
    if (section === "profile") {
      return profileUserId ? { kind: "author", userId: profileUserId } : { kind: "mine" };
    }
    return null;
  }, [section, roomFilter, hashtag, searchQuery, profileUserId]);

  const loadFeed = useCallback(async () => {
    if (!filter) return;
    setFeedLoading(true);
    setFeedError(null);
    try {
      const rows = await fetchFeed(filter);
      setPosts(await decorateSocialFlags(rows));
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : "Could not load the feed.");
      setPosts([]);
    } finally {
      setFeedLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    void loadFeed();
  }, [loadFeed]);

  const loadStories = useCallback(async () => {
    try {
      setStories(await fetchStories());
    } catch {
      setStories([]);
    }
  }, []);

  useEffect(() => {
    void supabase?.auth.getSession().then(({ data }) => setMyId(data.session?.user.id ?? null));
    void hasAcceptedGuidelines().then(setGuidelinesOk, () => setGuidelinesOk(false));
    void fetchRooms().then(setRooms, () => setRooms([]));
    void fetchMemberCount().then(setMemberCount);
    void loadStories();
  }, [loadStories]);

  useEffect(() => {
    const controller = new AbortController();
    const load = () =>
      fetchLiveQuotes(controller.signal).then(
        (q) => {
          setQuotes(q);
          setQuotesError(null);
        },
        (err: unknown) => {
          if (!controller.signal.aborted) {
            setQuotesError(err instanceof Error ? err.message : "Live markets unavailable.");
          }
        },
      );
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, 60_000);
    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  const go = (next: CommunitySection) => {
    setSection(next);
    setRoomFilter(null);
    setHashtag(null);
    setSearchQuery(null);
    if (next !== "profile") setProfileUserId(undefined);
  };

  const updatePost = (id: string, patch: Partial<CommunityPost>) =>
    setPosts((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const toggleLike = async (post: CommunityPost) => {
    const next = !post.likedByMe;
    updatePost(post.id, { likedByMe: next, likeCount: Math.max(0, post.likeCount + (next ? 1 : -1)) });
    try {
      await setLiked(post.id, next);
    } catch {
      updatePost(post.id, { likedByMe: post.likedByMe, likeCount: post.likeCount });
    }
  };

  const toggleBookmark = async (post: CommunityPost) => {
    const next = !post.bookmarkedByMe;
    updatePost(post.id, { bookmarkedByMe: next });
    try {
      await setBookmarked(post.id, next);
      if (!next && section === "bookmarks") setPosts((prev) => prev.filter((p) => p.id !== post.id));
    } catch {
      updatePost(post.id, { bookmarkedByMe: post.bookmarkedByMe });
    }
  };

  const toggleRepost = async (post: CommunityPost) => {
    const next = !post.repostedByMe;
    updatePost(post.id, {
      repostedByMe: next,
      repostCount: Math.max(0, (post.repostCount ?? 0) + (next ? 1 : -1)),
    });
    try {
      await setReposted(post.id, next);
    } catch (err) {
      updatePost(post.id, { repostedByMe: post.repostedByMe, repostCount: post.repostCount });
      setComposerError(err instanceof Error ? err.message : "Could not update repost.");
    }
  };

  const beginQuote = (post: CommunityPost) => {
    setQuoteOf({ id: post.id, preview: post.body.slice(0, 140) || "Shared media" });
    setPollEnabled(false);
    setSection("home");
    setRoomFilter(null);
    setHashtag(null);
    setSearchQuery(null);
  };

  const removePost = async (post: CommunityPost) => {
    if (!window.confirm("Delete this post?")) return;
    try {
      await deletePost(post.id);
      setPosts((prev) => prev.filter((p) => p.id !== post.id));
    } catch (err) {
      setFeedError(err instanceof Error ? err.message : "Could not delete the post.");
    }
  };

  const clearDraftMedia = () => {
    if (draftMedia?.preview.startsWith("blob:")) URL.revokeObjectURL(draftMedia.preview);
    setDraftMedia(null);
  };

  const onPickMedia = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setComposerError(null);
    setPosting(true);
    try {
      const uploaded = await uploadCommunityMedia(file);
      if (draftMedia?.preview.startsWith("blob:")) URL.revokeObjectURL(draftMedia.preview);
      setDraftMedia({
        url: uploaded.url,
        kind: uploaded.kind,
        preview: URL.createObjectURL(file),
      });
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not attach that file.");
    } finally {
      setPosting(false);
    }
  };

  const submitPost = async () => {
    setPosting(true);
    setComposerError(null);
    try {
      const shield = await scanWithHeraShield({
        body: draft,
        hasMedia: Boolean(draftMedia),
        mediaKind: draftMedia?.kind ?? null,
        scanProjects: true,
      });
      if (shield.content.verdict === "block") {
        const reason = shield.content.findings[0]?.detail || "Hera Shield blocked this post.";
        throw new Error(reason);
      }
      if (shield.projects.some((p) => p.riskBand === "CRITICAL" || p.riskBand === "HIGH")) {
        const risky = shield.projects.find((p) => p.riskBand === "CRITICAL" || p.riskBand === "HIGH");
        const proceed = window.confirm(
          `Hera Shield risk note (${risky?.riskBand}): ${risky?.summary || "Elevated risk signals."}\n\nAdvisory only — nothing is certified safe. Post anyway?`,
        );
        if (!proceed) return;
      }

      const roomId = draftRoom || roomFilter?.id || null;
      if (quoteOf) {
        await createQuotePost(quoteOf.id, draft, roomId);
        setQuoteOf(null);
      } else if (pollEnabled && pollQuestion.trim()) {
        const postId = await createPostWithId(
          draft,
          roomId,
          draftMedia ? { url: draftMedia.url, kind: draftMedia.kind } : null,
        );
        await createPostPoll(postId, pollQuestion, [...pollOptions]);
      } else {
        await createPost(
          draft,
          roomId,
          draftMedia ? { url: draftMedia.url, kind: draftMedia.kind } : null,
        );
      }
      setDraft("");
      clearDraftMedia();
      setPollEnabled(false);
      setPollQuestion("");
      setPollOptions(["", "", "", ""]);
      await loadFeed();
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not publish your post.");
    } finally {
      setPosting(false);
    }
  };

  const agree = async () => {
    setComposerError(null);
    try {
      await acceptGuidelines();
      setGuidelinesOk(true);
    } catch (err) {
      setComposerError(err instanceof Error ? err.message : "Could not save your agreement.");
    }
  };

  const toggleRoom = async (room: CommunityRoom) => {
    const next = !room.joined;
    setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, joined: next } : r)));
    try {
      await setRoomMembership(room.id, next);
    } catch {
      setRooms((prev) => prev.map((r) => (r.id === room.id ? { ...r, joined: room.joined } : r)));
    }
  };

  const openAuthor = (userId: string) => {
    setProfileUserId(userId);
    setSection("profile");
    setRoomFilter(null);
    setHashtag(null);
    setSearchQuery(null);
  };

  const openHashtag = (tag: string) => {
    setHashtag(tag.replace(/^#/, ""));
    setSearchQuery(null);
    setRoomFilter(null);
    setSection("explore");
  };

  const onSearch = (query: string) => {
    if (query.startsWith("#")) {
      openHashtag(query.slice(1));
      return;
    }
    setSearchQuery(query);
    setHashtag(null);
    setRoomFilter(null);
    setSection("explore");
  };

  const composer = (
    <Composer
      guidelinesOk={guidelinesOk}
      draft={draft}
      draftRoom={draftRoom}
      draftMedia={draftMedia}
      rooms={rooms}
      roomFilter={roomFilter}
      posting={posting}
      composerError={composerError}
      quoteOf={quoteOf}
      pollEnabled={pollEnabled}
      pollQuestion={pollQuestion}
      pollOptions={pollOptions}
      onDraftChange={setDraft}
      onDraftRoomChange={setDraftRoom}
      onClearMedia={clearDraftMedia}
      onPickMedia={(e) => void onPickMedia(e)}
      onSubmit={() => void submitPost()}
      onAgree={() => void agree()}
      onClearQuote={() => setQuoteOf(null)}
      onTogglePoll={() => setPollEnabled((v) => !v)}
      onPollQuestionChange={setPollQuestion}
      onPollOptionChange={(index, value) =>
        setPollOptions((prev) => {
          const next = [...prev] as [string, string, string, string];
          next[index] = value;
          return next;
        })
      }
    />
  );

  const feed = (
    <FeedList
      posts={posts}
      feedLoading={feedLoading}
      feedError={feedError}
      section={section}
      myId={myId}
      canInteract={guidelinesOk === true}
      onToggleLike={(post) => void toggleLike(post)}
      onToggleBookmark={(post) => void toggleBookmark(post)}
      onToggleRepost={(post) => void toggleRepost(post)}
      onQuote={beginQuote}
      onDelete={(post) => void removePost(post)}
      onOpenAuthor={openAuthor}
      onOpenHashtag={openHashtag}
      onError={setComposerError}
    />
  );

  let main: ReactNode;
  if (section === "communities" && !roomFilter) {
    main = (
      <div className="cx-rooms">
        {rooms.length ? (
          rooms.map((room) => (
            <article key={room.id} className="cx-room">
              <span className="cx-room__icon" aria-hidden>
                {room.icon ?? "◈"}
              </span>
              <div className="cx-room__text">
                <button type="button" className="cx-room__name" onClick={() => setRoomFilter(room)}>
                  {room.name}
                </button>
                <p className="cx-muted">{room.description}</p>
              </div>
              <button
                type="button"
                className={`cx-btn${room.joined ? " cx-btn--ghost" : ""}`}
                onClick={() => void toggleRoom(room)}
              >
                {room.joined ? "Joined" : "Join"}
              </button>
            </article>
          ))
        ) : (
          <p className="cx-muted">Communities are loading or not set up yet.</p>
        )}
      </div>
    );
  } else if (section === "notifications") {
    main = <NotificationsPanel onError={setComposerError} />;
  } else if (section === "messages") {
    main = (
      <div className="cx-empty">
        <span className="community__sentinel" aria-hidden>
          ✉
        </span>
        <p>Private messages are coming soon, with Sentinel scam screening built in.</p>
      </div>
    );
  } else if (section === "markets") {
    main = (
      <>
        <LiveMarkets quotes={quotes} error={quotesError} />
        <Link className="cx-btn cx-btn--block" to="/markets">
          Open full market intelligence
        </Link>
      </>
    );
  } else if (section === "forge") {
    main = (
      <ForgeStudio
        canPublish={guidelinesOk === true}
        onPublished={() => {
          setSection("home");
          void loadFeed();
        }}
        onError={setComposerError}
      />
    );
  } else if (section === "lens") {
    main = (
      <TitanLens
        canPublish={guidelinesOk === true}
        onPublished={() => {
          setSection("home");
          void loadFeed();
        }}
        onError={setComposerError}
      />
    );
  } else if (section === "learn") {
    main = (
      <div className="cx-rooms">
        <Link className="cx-room cx-room--link" to="/blog">
          <span className="cx-room__icon" aria-hidden>
            ✦
          </span>
          <div className="cx-room__text">
            <strong>SyNexus Journal</strong>
            <p className="cx-muted">Wallet safety, scam spotting and market basics.</p>
          </div>
        </Link>
        <Link className="cx-room cx-room--link" to="/faq">
          <span className="cx-room__icon" aria-hidden>
            ?
          </span>
          <div className="cx-room__text">
            <strong>FAQ</strong>
            <p className="cx-muted">How SyNexus, Sentinel and swaps work.</p>
          </div>
        </Link>
        <Link className="cx-room cx-room--link" to="/trust">
          <span className="cx-room__icon" aria-hidden>
            🛡
          </span>
          <div className="cx-room__text">
            <strong>Trust & Security</strong>
            <p className="cx-muted">How we protect members and their accounts.</p>
          </div>
        </Link>
      </div>
    );
  } else {
    main = (
      <>
        {section === "profile" ? <ProfilePanel userId={profileUserId} onError={setComposerError} /> : null}
        {section === "profile" && owner && !profileUserId ? <StaffModPanel /> : null}
        {roomFilter ? (
          <div className="cx-room-bar">
            <button type="button" className="cx-btn cx-btn--ghost" onClick={() => setRoomFilter(null)}>
              ‹ All communities
            </button>
            <strong>
              {roomFilter.icon} {roomFilter.name}
            </strong>
          </div>
        ) : null}
        {hashtag ? (
          <div className="cx-room-bar">
            <button type="button" className="cx-btn cx-btn--ghost" onClick={() => setHashtag(null)}>
              ‹ Clear tag
            </button>
            <strong>#{hashtag}</strong>
          </div>
        ) : null}
        {searchQuery ? (
          <div className="cx-room-bar">
            <button type="button" className="cx-btn cx-btn--ghost" onClick={() => setSearchQuery(null)}>
              ‹ Clear search
            </button>
            <strong>Results for “{searchQuery}”</strong>
          </div>
        ) : null}
        {(section === "home" || section === "explore") && !roomFilter && !hashtag && !searchQuery ? (
          <StoriesStrip
            stories={stories}
            myId={myId}
            canPost={guidelinesOk === true}
            onChanged={() => void loadStories()}
            onError={setComposerError}
          />
        ) : null}
        {section !== "bookmarks" ? composer : null}
        {feed}
      </>
    );
  }

  const title = roomFilter
    ? roomFilter.name
    : hashtag
      ? `#${hashtag}`
      : searchQuery
        ? `Search`
        : (COMMUNITY_NAV.find((n) => n.id === section)?.label ?? THE_WIRE_NAME);

  return (
    <main className="community cx">
      <CommunityHero compact />

      <div className="cx-stage">
        <div className="cx-shell">
          <CommunityNav section={section} owner={owner} onNavigate={go} />

          <div className="cx-main">
            <CommunitySearch onSearch={onSearch} />
            {section === "home" && !roomFilter && !hashtag && !searchQuery ? (
              <div className="cx-wire-head">
                <h2 className="cx-main__title">{THE_WIRE_NAME}</h2>
                <p className="cx-muted">Crypto news, product updates, and what’s new — live for members.</p>
              </div>
            ) : (
              <h2 className="cx-main__title">{title}</h2>
            )}
            {main}
          </div>

          <CommunityRail
            showMarkets={section !== "markets"}
            quotes={quotes}
            quotesError={quotesError}
            memberCount={memberCount}
            activityPosts={posts}
            showActivity={Boolean(filter)}
            feedLoading={feedLoading}
            feedError={feedError}
          />
        </div>
      </div>
    </main>
  );
}
