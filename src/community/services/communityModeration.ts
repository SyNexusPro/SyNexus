import { supabase } from "../../lib/supabaseClient";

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

export type ReportReason =
  | "spam"
  | "phishing"
  | "impersonation"
  | "adult"
  | "harassment"
  | "scam_promo"
  | "other";

export async function reportPost(input: {
  postId?: string | null;
  targetUserId?: string | null;
  reason: ReportReason;
  detail?: string;
}): Promise<void> {
  const { error } = await client().from("community_reports").insert({
    post_id: input.postId ?? null,
    target_user_id: input.targetUserId ?? null,
    reason: input.reason,
    detail: input.detail?.trim().slice(0, 1000) || null,
  });
  if (error) throw new Error(error.message || "Could not submit report.");
}

export async function blockUser(userId: string): Promise<void> {
  const me = await currentUserId();
  if (me === userId) throw new Error("You cannot block yourself.");
  const { error } = await client().from("community_blocks").insert({
    blocker_id: me,
    blocked_id: userId,
  });
  if (error && !/duplicate key/i.test(error.message)) {
    throw new Error(error.message || "Could not block member.");
  }
}

export async function submitAppeal(message: string): Promise<void> {
  const text = message.trim();
  if (!text) throw new Error("Write an appeal message.");
  const { error } = await client().from("community_appeals").insert({ message: text });
  if (error) throw new Error(error.message || "Could not submit appeal.");
}
