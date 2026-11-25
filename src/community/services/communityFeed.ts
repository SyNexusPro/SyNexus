import { supabase } from "../../lib/supabaseClient";
import { publishAuthorizedPosts } from "../../lib/synexus/eventBus";
import type { CommunityMediaKind } from "./communityMedia";

export type CommunityPost = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string | null;
  authorAvatar: string | null;
  body: string;
  tags: string[];
  communityId: string | null;
  mediaUrl: string | null;
  mediaKind: CommunityMediaKind | null;
  likeCount: number;
  commentCount: number;
  repostCount: number;
  quoteOfId: string | null;
  createdAt: string;
  likedByMe: boolean;
  bookmarkedByMe: boolean;
  repostedByMe: boolean;
  /** True when this row came from The Wire desk bots. */
  fromWire?: boolean;
  sourceUrl?: string | null;
};

export type CommunityStory = {
  id: string;
  authorId: string;
  authorName: string;
  authorHandle: string | null;
  authorAvatar: string | null;
  mediaUrl: string;
  mediaKind: CommunityMediaKind;
  caption: string;
  createdAt: string;
  expiresAt: string;
  viewedByMe: boolean;
};

export type CommunityRoom = {
  id: string;
  slug: string;
  name: string;
  description: string;
  icon: string | null;
  joined: boolean;
};

export type LiveQuote = {
  symbol: string;
  name: string;
  price: number;
  changePct: number | null;
};

type PostRow = {
  id: string;
  author_id: string;
  author_name: string;
  author_handle: string | null;
  author_avatar: string | null;
  body: string;
  tags: string[] | null;
  community_id: string | null;
  media_url: string | null;
  media_kind: CommunityMediaKind | null;
  like_count: number;
  comment_count: number;
  repost_count?: number | null;
  quote_of_id?: string | null;
  created_at: string;
};

type StoryRow = {
  id: string;
  author_id: string;
  author_name: string;
  author_handle: string | null;
  author_avatar: string | null;
  media_url: string;
  media_kind: CommunityMediaKind;
  caption: string | null;
  created_at: string;
  expires_at: string;
};

const POST_COLUMNS_CORE =
  "id, author_id, author_name, author_handle, author_avatar, body, tags, community_id, like_count, comment_count, created_at";
const POST_COLUMNS =
  "id, author_id, author_name, author_handle, author_avatar, body, tags, community_id, media_url, media_kind, like_count, comment_count, repost_count, quote_of_id, created_at";
const POST_COLUMNS_MEDIA =
  "id, author_id, author_name, author_handle, author_avatar, body, tags, community_id, media_url, media_kind, like_count, comment_count, created_at";

const STORY_COLUMNS =
  "id, author_id, author_name, author_handle, author_avatar, media_url, media_kind, caption, created_at, expires_at";

function isMissingMediaColumn(message: string | undefined): boolean {
  return /media_url|media_kind|community_stories|schema cache/i.test(message ?? "");
}

export const COMMUNITY_GUIDELINES_VERSION = 1;

function client() {
  if (!supabase) throw new Error("Community is unavailable right now.");
  return supabase;
}

async function currentUserId(): Promise<string> {
  const { data } = await client().auth.getSession();
  const id = data.session?.user.id;
  if (!id) throw new Error("Sign in to continue.");
  return id;
}

function friendlyError(message: string | undefined, fallback: string): Error {
  const text = message ?? "";
  if (/relation .* does not exist|schema cache/i.test(text)) {
    return new Error("The community feed is still being set up.");
  }
  if (/row-level security|violates row-level/i.test(text)) {
    return new Error("Accept the community guidelines before posting.");
  }
  if (/wallet secrets|Slow down/i.test(text)) return new Error(text.replace(/^.*?:\s*/, ""));
  return new Error(text || fallback);
}

async function blockedAuthorIds(userId: string): Promise<Set<string>> {
  const { data, error } = await client()
    .from("community_blocks")
    .select("blocked_id")
    .eq("blocker_id", userId);
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) return new Set();
    throw friendlyError(error.message, "Could not load blocks.");
  }
  return new Set((data ?? []).map((r: { blocked_id: string }) => r.blocked_id));
}

async function decorate(rows: PostRow[]): Promise<CommunityPost[]> {
  if (!rows.length) return [];
  const userId = await currentUserId();
  const blocked = await blockedAuthorIds(userId);
  const visible = rows.filter((r) => !blocked.has(r.author_id));
  if (!visible.length) return [];
  const ids = visible.map((r) => r.id);
  const [likes, marks] = await Promise.all([
    client().from("community_post_likes").select("post_id").eq("user_id", userId).in("post_id", ids),
    client().from("community_bookmarks").select("post_id").eq("user_id", userId).in("post_id", ids),
  ]);
  const liked = new Set((likes.data ?? []).map((r: { post_id: string }) => r.post_id));
  const marked = new Set((marks.data ?? []).map((r: { post_id: string }) => r.post_id));
  return visible.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorHandle: r.author_handle,
    authorAvatar: r.author_avatar,
    body: r.body,
    tags: r.tags ?? [],
    communityId: r.community_id,
    mediaUrl: r.media_url ?? null,
    mediaKind: r.media_kind ?? null,
    likeCount: r.like_count,
    commentCount: r.comment_count,
    repostCount: r.repost_count ?? 0,
    quoteOfId: r.quote_of_id ?? null,
    createdAt: r.created_at,
    likedByMe: liked.has(r.id),
    bookmarkedByMe: marked.has(r.id),
    repostedByMe: false,
  }));
}

export type FeedFilter =
  | { kind: "latest" }
  | { kind: "top" }
  | { kind: "following" }
  | { kind: "room"; communityId: string }
  | { kind: "mine" }
  | { kind: "bookmarks" }
  | { kind: "hashtag"; tag: string }
  | { kind: "author"; userId: string }
  | { kind: "search"; query: string };

type SelectPostsResult = {
  data: unknown[] | null;
  error: { message: string } | null;
};

async function selectPosts(columns: string, filter: FeedFilter, limit: number): Promise<SelectPostsResult> {
  if (filter.kind === "bookmarks") {
    const userId = await currentUserId();
    const result = await client()
      .from("community_bookmarks")
      .select(`created_at, community_posts(${columns})`)
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(limit);
    return { data: (result.data as unknown[] | null) ?? null, error: result.error };
  }

  if (filter.kind === "following") {
    const userId = await currentUserId();
    const { data: follows, error: followError } = await client()
      .from("community_follows")
      .select("following_id")
      .eq("follower_id", userId);
    if (followError) {
      return { data: null, error: followError };
    }
    const ids = (follows ?? []).map((r: { following_id: string }) => r.following_id);
    if (!ids.length) return { data: [], error: null };
    const result = await client()
      .from("community_posts")
      .select(columns)
      .eq("status", "published")
      .in("author_id", ids)
      .order("created_at", { ascending: false })
      .limit(limit);
    return { data: (result.data as unknown[] | null) ?? null, error: result.error };
  }

  let query = client().from("community_posts").select(columns).eq("status", "published");
  if (filter.kind === "room") query = query.eq("community_id", filter.communityId);
  if (filter.kind === "mine") query = query.eq("author_id", await currentUserId());
  if (filter.kind === "author") query = query.eq("author_id", filter.userId);
  if (filter.kind === "hashtag") query = query.contains("tags", [filter.tag]);
  if (filter.kind === "search") {
    const q = filter.query.replace(/[%_,]/g, "").trim();
    if (q) query = query.or(`body.ilike.%${q}%,author_name.ilike.%${q}%,author_handle.ilike.%${q}%`);
  }
  query =
    filter.kind === "top"
      ? query.order("like_count", { ascending: false }).order("created_at", { ascending: false })
      : query.order("created_at", { ascending: false });
  const result = await query.limit(limit);
  return { data: (result.data as unknown[] | null) ?? null, error: result.error };
}

type WireRow = {
  id: string;
  bot_slug: string;
  body: string;
  tags: string[] | null;
  source_url: string | null;
  author_name: string;
  author_handle: string | null;
  author_avatar: string | null;
  created_at: string;
};

async function fetchWireItems(limit: number): Promise<CommunityPost[]> {
  const { data, error } = await client()
    .from("community_wire_items")
    .select(
      "id, bot_slug, body, tags, source_url, author_name, author_handle, author_avatar, created_at",
    )
    .eq("status", "published")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) {
    if (isMissingMediaColumn(error.message) || /community_wire_items|schema cache/i.test(error.message)) {
      return [];
    }
    throw friendlyError(error.message, "Could not load The Wire.");
  }
  return ((data ?? []) as WireRow[]).map((r) => ({
    id: r.id,
    authorId: `wire:${r.bot_slug}`,
    authorName: r.author_name,
    authorHandle: r.author_handle,
    authorAvatar: r.author_avatar,
    body: r.body,
    tags: r.tags ?? [],
    communityId: null,
    mediaUrl: null,
    mediaKind: null,
    likeCount: 0,
    commentCount: 0,
    repostCount: 0,
    quoteOfId: null,
    createdAt: r.created_at,
    likedByMe: false,
    bookmarkedByMe: false,
    repostedByMe: false,
    fromWire: true,
    sourceUrl: r.source_url,
  }));
}

function isMissingSocialColumn(message: string | undefined): boolean {
  return /repost_count|quote_of_id|community_follows|schema cache/i.test(message ?? "");
}

export async function fetchFeed(filter: FeedFilter, limit = 30): Promise<CommunityPost[]> {
  let result = await selectPosts(POST_COLUMNS, filter, limit);
  if (result.error && isMissingSocialColumn(result.error.message)) {
    result = await selectPosts(POST_COLUMNS_MEDIA, filter, limit);
  }
  if (result.error && isMissingMediaColumn(result.error.message)) {
    result = await selectPosts(POST_COLUMNS_CORE, filter, limit);
  }
  if (result.error) throw friendlyError(result.error.message, "Could not load the feed.");

  const rows =
    filter.kind === "bookmarks"
      ? (result.data ?? [])
          .map((r) => (r as unknown as { community_posts: PostRow | null }).community_posts)
          .filter((r): r is PostRow => Boolean(r))
      : ((result.data ?? []) as unknown as PostRow[]);

  const posts = await decorate(rows);

  // The Wire desk bots land in community_wire_items and merge into home / explore.
  if (filter.kind === "latest" || filter.kind === "top") {
    const wire = await fetchWireItems(limit);
    const merged = [...posts, ...wire].sort((a, b) => {
      if (filter.kind === "top") {
        if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
      }
      return Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });
    const sliced = merged.slice(0, limit);
    publishAuthorizedPosts(sliced);
    return sliced;
  }

  publishAuthorizedPosts(posts);
  return posts;
}

export async function createPostWithId(
  body: string,
  communityId: string | null,
  media?: { url: string; kind: CommunityMediaKind } | null,
): Promise<string> {
  const text = body.trim();
  if (!text && !media?.url) throw new Error("Write something or add a photo first.");
  if (text.length > 2000) throw new Error("Posts are limited to 2,000 characters.");
  const tags = Array.from(new Set((text.match(/#[A-Za-z0-9_]{2,24}/g) ?? []).map((t) => t.slice(1)))).slice(0, 5);
  const { data, error } = await client()
    .from("community_posts")
    .insert({
      body: text,
      community_id: communityId,
      tags,
      media_url: media?.url ?? null,
      media_kind: media?.kind ?? null,
    })
    .select("id")
    .single();
  if (error) throw friendlyError(error.message, "Could not publish your post.");
  return data.id as string;
}

export async function createPost(
  body: string,
  communityId: string | null,
  media?: { url: string; kind: CommunityMediaKind } | null,
): Promise<void> {
  const text = body.trim();
  if (!text && !media?.url) throw new Error("Write something or add a photo first.");
  if (text.length > 2000) throw new Error("Posts are limited to 2,000 characters.");
  const tags = Array.from(new Set((text.match(/#[A-Za-z0-9_]{2,24}/g) ?? []).map((t) => t.slice(1)))).slice(0, 5);
  const { error } = await client()
    .from("community_posts")
    .insert({
      body: text,
      community_id: communityId,
      tags,
      media_url: media?.url ?? null,
      media_kind: media?.kind ?? null,
    });
  if (error) throw friendlyError(error.message, "Could not publish your post.");
}

export async function fetchStories(): Promise<CommunityStory[]> {
  const userId = await currentUserId();
  const { data, error } = await client()
    .from("community_stories")
    .select(STORY_COLUMNS)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(60);
  if (error) throw friendlyError(error.message, "Could not load Stories.");
  const rows = (data ?? []) as StoryRow[];
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const { data: views } = await client()
    .from("community_story_views")
    .select("story_id")
    .eq("user_id", userId)
    .in("story_id", ids);
  const viewed = new Set((views ?? []).map((r: { story_id: string }) => r.story_id));
  return rows.map((r) => ({
    id: r.id,
    authorId: r.author_id,
    authorName: r.author_name,
    authorHandle: r.author_handle,
    authorAvatar: r.author_avatar,
    mediaUrl: r.media_url,
    mediaKind: r.media_kind,
    caption: r.caption ?? "",
    createdAt: r.created_at,
    expiresAt: r.expires_at,
    viewedByMe: viewed.has(r.id),
  }));
}

export async function createStory(
  media: { url: string; kind: CommunityMediaKind },
  caption = "",
): Promise<void> {
  const text = caption.trim();
  if (text.length > 280) throw new Error("Story captions are limited to 280 characters.");
  const { error } = await client().from("community_stories").insert({
    media_url: media.url,
    media_kind: media.kind,
    caption: text,
  });
  if (error) throw friendlyError(error.message, "Could not publish your Story.");
}

export async function markStoryViewed(storyId: string): Promise<void> {
  const userId = await currentUserId();
  const { error } = await client()
    .from("community_story_views")
    .insert({ story_id: storyId, user_id: userId });
  if (error && !/duplicate key/i.test(error.message)) {
    throw friendlyError(error.message, "Could not mark Story as viewed.");
  }
}

export async function deletePost(postId: string): Promise<void> {
  const { error } = await client().from("community_posts").delete().eq("id", postId);
  if (error) throw friendlyError(error.message, "Could not delete the post.");
}

export async function setLiked(postId: string, liked: boolean): Promise<void> {
  const userId = await currentUserId();
  const table = client().from("community_post_likes");
  const { error } = liked
    ? await table.insert({ post_id: postId, user_id: userId })
    : await table.delete().eq("post_id", postId).eq("user_id", userId);
  if (error && !/duplicate key/i.test(error.message)) throw friendlyError(error.message, "Could not update like.");
}

export async function setBookmarked(postId: string, bookmarked: boolean): Promise<void> {
  const userId = await currentUserId();
  const table = client().from("community_bookmarks");
  const { error } = bookmarked
    ? await table.insert({ post_id: postId, user_id: userId })
    : await table.delete().eq("post_id", postId).eq("user_id", userId);
  if (error && !/duplicate key/i.test(error.message)) throw friendlyError(error.message, "Could not update bookmark.");
}

export async function hasAcceptedGuidelines(): Promise<boolean> {
  const userId = await currentUserId();
  const { data } = await client()
    .from("community_profiles")
    .select("guidelines_version, guidelines_accepted_at")
    .eq("user_id", userId)
    .maybeSingle();
  return Boolean(data?.guidelines_accepted_at && data.guidelines_version === COMMUNITY_GUIDELINES_VERSION);
}

export async function acceptGuidelines(): Promise<void> {
  const userId = await currentUserId();
  const { error } = await client().from("community_profiles").upsert({
    user_id: userId,
    guidelines_version: COMMUNITY_GUIDELINES_VERSION,
    guidelines_accepted_at: new Date().toISOString(),
  });
  if (error) throw friendlyError(error.message, "Could not save your agreement.");
}

export async function fetchRooms(): Promise<CommunityRoom[]> {
  const userId = await currentUserId();
  const [rooms, joined] = await Promise.all([
    client()
      .from("communities")
      .select("id, slug, name, description, icon")
      .eq("status", "active")
      .order("sort_order", { ascending: true }),
    client().from("community_members").select("community_id").eq("user_id", userId).eq("status", "active"),
  ]);
  if (rooms.error) throw friendlyError(rooms.error.message, "Could not load communities.");
  const mine = new Set((joined.data ?? []).map((r: { community_id: string }) => r.community_id));
  return (rooms.data ?? []).map((r) => ({
    id: r.id as string,
    slug: r.slug as string,
    name: r.name as string,
    description: (r.description as string) ?? "",
    icon: (r.icon as string | null) ?? null,
    joined: mine.has(r.id as string),
  }));
}

export async function setRoomMembership(communityId: string, join: boolean): Promise<void> {
  const userId = await currentUserId();
  const table = client().from("community_members");
  const { error } = join
    ? await table.insert({ community_id: communityId, user_id: userId, role: "member", status: "active" })
    : await table.delete().eq("community_id", communityId).eq("user_id", userId);
  if (error && !/duplicate key/i.test(error.message)) throw friendlyError(error.message, "Could not update membership.");
}

export async function fetchMemberCount(): Promise<number | null> {
  const { data, error } = await client().rpc("community_member_count");
  if (error || typeof data !== "number") return null;
  return data;
}

const MARKET_IDS = ["bitcoin", "ethereum", "solana", "binancecoin", "ripple"];

export async function fetchLiveQuotes(signal?: AbortSignal): Promise<LiveQuote[]> {
  const response = await fetch(
    `https://api.coingecko.com/api/v3/coins/markets?vs_currency=usd&ids=${MARKET_IDS.join(",")}&sparkline=false`,
    { signal },
  );
  if (!response.ok) throw new Error("Live markets unavailable.");
  const rows = (await response.json()) as {
    id: string;
    symbol: string;
    name: string;
    current_price: number;
    price_change_percentage_24h: number | null;
  }[];
  return MARKET_IDS.map((id) => rows.find((r) => r.id === id))
    .filter((r): r is NonNullable<typeof r> => Boolean(r))
    .map((r) => ({
      symbol: r.symbol.toUpperCase(),
      name: r.name,
      price: r.current_price,
      changePct: r.price_change_percentage_24h,
    }));
}

export function timeAgo(iso: string): string {
  const seconds = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}
