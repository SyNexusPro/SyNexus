import { supabase } from "../../lib/supabaseClient";
import type { CommunityPost } from "./communityFeed";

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
    return new Error("This Wire feature is still being set up. Ask the owner to run the latest community migration.");
  }
  if (/row-level security|violates row-level/i.test(text)) {
    return new Error("Accept the community guidelines before interacting.");
  }
  if (/wallet secrets|Slow down/i.test(text)) return new Error(text.replace(/^.*?:\s*/, ""));
  return new Error(text || fallback);
}

export type CommunityComment = {
  id: string;
  postId: string;
  authorId: string;
  authorName: string;
  authorHandle: string | null;
  authorAvatar: string | null;
  body: string;
  createdAt: string;
};

export type CommunityNotification = {
  id: string;
  kind: "like" | "reply" | "follow" | "repost" | "quote" | "mention";
  actorId: string | null;
  actorName: string;
  postId: string | null;
  commentId: string | null;
  body: string | null;
  readAt: string | null;
  createdAt: string;
};

export type WireProfile = {
  userId: string;
  displayName: string;
  handle: string | null;
  avatarUrl: string | null;
  bio: string;
  bannerUrl: string | null;
  website: string | null;
  followerCount: number;
  followingCount: number;
  followedByMe: boolean;
  isMe: boolean;
};

export type CommunityPoll = {
  id: string;
  postId: string;
  question: string;
  endsAt: string | null;
  options: { id: string; label: string; voteCount: number; sortOrder: number }[];
  myOptionId: string | null;
  totalVotes: number;
};

export async function fetchComments(postId: string): Promise<CommunityComment[]> {
  const { data, error } = await client()
    .from("community_comments")
    .select("id, post_id, author_id, author_name, author_handle, author_avatar, body, created_at")
    .eq("post_id", postId)
    .eq("status", "published")
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) throw friendlyError(error.message, "Could not load replies.");
  return (data ?? []).map((r) => ({
    id: r.id as string,
    postId: r.post_id as string,
    authorId: r.author_id as string,
    authorName: r.author_name as string,
    authorHandle: (r.author_handle as string | null) ?? null,
    authorAvatar: (r.author_avatar as string | null) ?? null,
    body: r.body as string,
    createdAt: r.created_at as string,
  }));
}

export async function createComment(postId: string, body: string): Promise<void> {
  const text = body.trim();
  if (!text) throw new Error("Write a reply first.");
  if (text.length > 1000) throw new Error("Replies are limited to 1,000 characters.");
  const { error } = await client().from("community_comments").insert({ post_id: postId, body: text });
  if (error) throw friendlyError(error.message, "Could not post your reply.");
}

export async function deleteComment(commentId: string): Promise<void> {
  const { error } = await client().from("community_comments").delete().eq("id", commentId);
  if (error) throw friendlyError(error.message, "Could not delete the reply.");
}

export async function setReposted(postId: string, reposted: boolean): Promise<void> {
  const userId = await currentUserId();
  const table = client().from("community_reposts");
  const { error } = reposted
    ? await table.insert({ post_id: postId, user_id: userId })
    : await table.delete().eq("post_id", postId).eq("user_id", userId);
  if (error && !/duplicate key/i.test(error.message)) {
    throw friendlyError(error.message, "Could not update repost.");
  }
}

export async function createQuotePost(
  quoteOfId: string,
  body: string,
  communityId: string | null = null,
): Promise<void> {
  const text = body.trim();
  if (!text) throw new Error("Add your take to quote this post.");
  if (text.length > 2000) throw new Error("Quotes are limited to 2,000 characters.");
  const tags = Array.from(new Set((text.match(/#[A-Za-z0-9_]{2,24}/g) ?? []).map((t) => t.slice(1)))).slice(0, 5);
  const { error } = await client().from("community_posts").insert({
    body: text,
    community_id: communityId,
    tags,
    quote_of_id: quoteOfId,
  });
  if (error) throw friendlyError(error.message, "Could not publish your quote.");
}

export async function setFollowing(userId: string, follow: boolean): Promise<void> {
  const me = await currentUserId();
  if (me === userId) throw new Error("You cannot follow yourself.");
  const table = client().from("community_follows");
  const { error } = follow
    ? await table.insert({ follower_id: me, following_id: userId })
    : await table.delete().eq("follower_id", me).eq("following_id", userId);
  if (error && !/duplicate key/i.test(error.message)) {
    throw friendlyError(error.message, "Could not update follow.");
  }
}

export async function fetchNotifications(limit = 40): Promise<CommunityNotification[]> {
  const userId = await currentUserId();
  const { data, error } = await client()
    .from("community_notifications")
    .select("id, kind, actor_id, actor_name, post_id, comment_id, body, read_at, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw friendlyError(error.message, "Could not load notifications.");
  return (data ?? []).map((r) => ({
    id: r.id as string,
    kind: r.kind as CommunityNotification["kind"],
    actorId: (r.actor_id as string | null) ?? null,
    actorName: r.actor_name as string,
    postId: (r.post_id as string | null) ?? null,
    commentId: (r.comment_id as string | null) ?? null,
    body: (r.body as string | null) ?? null,
    readAt: (r.read_at as string | null) ?? null,
    createdAt: r.created_at as string,
  }));
}

export async function markNotificationsRead(ids?: string[]): Promise<void> {
  const userId = await currentUserId();
  let query = client()
    .from("community_notifications")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);
  if (ids?.length) query = query.in("id", ids);
  const { error } = await query;
  if (error) throw friendlyError(error.message, "Could not mark notifications read.");
}

export async function fetchWireProfile(userId?: string): Promise<WireProfile> {
  const me = await currentUserId();
  const target = userId ?? me;
  const [{ data: profile }, { data: community }, followers, following, mine] = await Promise.all([
    client().from("profiles").select("id, username, display_name, avatar_url").eq("id", target).maybeSingle(),
    client()
      .from("community_profiles")
      .select("bio, banner_url, website")
      .eq("user_id", target)
      .maybeSingle(),
    client().from("community_follows").select("follower_id", { count: "exact", head: true }).eq("following_id", target),
    client().from("community_follows").select("following_id", { count: "exact", head: true }).eq("follower_id", target),
    target === me
      ? Promise.resolve({ data: null })
      : client()
          .from("community_follows")
          .select("follower_id")
          .eq("follower_id", me)
          .eq("following_id", target)
          .maybeSingle(),
  ]);

  return {
    userId: target,
    displayName:
      (profile?.display_name as string | null)?.trim() ||
      (profile?.username as string | null)?.trim() ||
      "Member",
    handle: (profile?.username as string | null) ?? null,
    avatarUrl: (profile?.avatar_url as string | null) ?? null,
    bio: (community?.bio as string | null) ?? "",
    bannerUrl: (community?.banner_url as string | null) ?? null,
    website: (community?.website as string | null) ?? null,
    followerCount: followers.count ?? 0,
    followingCount: following.count ?? 0,
    followedByMe: Boolean(mine.data),
    isMe: target === me,
  };
}

export async function updateWireProfile(input: {
  bio?: string;
  website?: string | null;
  bannerUrl?: string | null;
}): Promise<void> {
  const userId = await currentUserId();
  const bio = input.bio?.trim() ?? "";
  if (bio.length > 280) throw new Error("Bios are limited to 280 characters.");
  const website = input.website?.trim() || null;
  if (website && website.length > 200) throw new Error("Website links are limited to 200 characters.");
  const { error } = await client().from("community_profiles").upsert({
    user_id: userId,
    bio: bio || null,
    website,
    banner_url: input.bannerUrl ?? null,
  });
  if (error) throw friendlyError(error.message, "Could not save your profile.");
}

export async function fetchPollForPost(postId: string): Promise<CommunityPoll | null> {
  const userId = await currentUserId();
  const { data: poll, error } = await client()
    .from("community_polls")
    .select("id, post_id, question, ends_at")
    .eq("post_id", postId)
    .maybeSingle();
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) return null;
    throw friendlyError(error.message, "Could not load poll.");
  }
  if (!poll) return null;
  const [{ data: options }, { data: vote }] = await Promise.all([
    client()
      .from("community_poll_options")
      .select("id, label, vote_count, sort_order")
      .eq("poll_id", poll.id)
      .order("sort_order", { ascending: true }),
    client()
      .from("community_poll_votes")
      .select("option_id")
      .eq("poll_id", poll.id)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  const opts = (options ?? []).map((o) => ({
    id: o.id as string,
    label: o.label as string,
    voteCount: o.vote_count as number,
    sortOrder: o.sort_order as number,
  }));
  return {
    id: poll.id as string,
    postId: poll.post_id as string,
    question: poll.question as string,
    endsAt: (poll.ends_at as string | null) ?? null,
    options: opts,
    myOptionId: (vote?.option_id as string | null) ?? null,
    totalVotes: opts.reduce((sum, o) => sum + o.voteCount, 0),
  };
}

export async function createPostPoll(
  postId: string,
  question: string,
  optionLabels: string[],
  endsAt?: string | null,
): Promise<void> {
  const q = question.trim();
  const options = optionLabels.map((l) => l.trim()).filter(Boolean).slice(0, 4);
  if (!q) throw new Error("Add a poll question.");
  if (options.length < 2) throw new Error("Polls need at least two options.");
  const { data: poll, error } = await client()
    .from("community_polls")
    .insert({ post_id: postId, question: q, ends_at: endsAt ?? null })
    .select("id")
    .single();
  if (error) throw friendlyError(error.message, "Could not create poll.");
  const rows = options.map((label, i) => ({
    poll_id: poll.id as string,
    label,
    sort_order: i,
  }));
  const { error: optError } = await client().from("community_poll_options").insert(rows);
  if (optError) throw friendlyError(optError.message, "Could not save poll options.");
}

export async function votePoll(pollId: string, optionId: string): Promise<void> {
  const userId = await currentUserId();
  const { data: existing } = await client()
    .from("community_poll_votes")
    .select("option_id")
    .eq("poll_id", pollId)
    .eq("user_id", userId)
    .maybeSingle();
  if (existing?.option_id) {
    const { error } = await client()
      .from("community_poll_votes")
      .update({ option_id: optionId })
      .eq("poll_id", pollId)
      .eq("user_id", userId);
    if (error) throw friendlyError(error.message, "Could not update vote.");
    return;
  }
  const { error } = await client().from("community_poll_votes").insert({
    poll_id: pollId,
    option_id: optionId,
    user_id: userId,
  });
  if (error) throw friendlyError(error.message, "Could not cast vote.");
}

/** Attach social flags that may be missing until migration is applied. */
export async function decorateSocialFlags(
  posts: CommunityPost[],
): Promise<CommunityPost[]> {
  if (!posts.length) return posts;
  const userId = await currentUserId();
  const ids = posts.filter((p) => !p.fromWire).map((p) => p.id);
  if (!ids.length) return posts;
  const { data, error } = await client()
    .from("community_reposts")
    .select("post_id")
    .eq("user_id", userId)
    .in("post_id", ids);
  if (error) {
    if (/relation .* does not exist|schema cache/i.test(error.message)) return posts;
    throw friendlyError(error.message, "Could not load reposts.");
  }
  const reposted = new Set((data ?? []).map((r: { post_id: string }) => r.post_id));
  return posts.map((p) =>
    p.fromWire
      ? p
      : {
          ...p,
          repostedByMe: reposted.has(p.id),
          repostCount: p.repostCount ?? 0,
        },
  );
}
