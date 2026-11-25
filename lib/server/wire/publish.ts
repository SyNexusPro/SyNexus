import type { SupabaseClient } from "@supabase/supabase-js";
import type { WireCandidate } from "./sources.js";

export type WirePublishResult = {
  attempted: number;
  posted: number;
  skipped: number;
  errors: string[];
  postedIds: string[];
};

/** Publish Wire candidates through the security-definer RPC (service role). */
export async function publishWireCandidates(
  admin: SupabaseClient,
  candidates: WireCandidate[],
  options: { maxPosts?: number } = {},
): Promise<WirePublishResult> {
  const maxPosts = options.maxPosts ?? 5;
  const result: WirePublishResult = {
    attempted: 0,
    posted: 0,
    skipped: 0,
    errors: [],
    postedIds: [],
  };

  const seenBots = new Set<string>();
  for (const candidate of candidates) {
    if (result.posted >= maxPosts) break;
    // One fresh item per bot per minute tick keeps The Wire readable.
    if (seenBots.has(candidate.bot)) continue;
    result.attempted += 1;
    try {
      const { data, error } = await admin.rpc("publish_wire_update", {
        p_bot_slug: candidate.bot,
        p_body: candidate.body,
        p_tags: candidate.tags,
        p_fingerprint: candidate.fingerprint,
        p_source_url: candidate.sourceUrl ?? null,
      });
      if (error) {
        result.errors.push(`${candidate.bot}: ${error.message}`);
        continue;
      }
      if (data) {
        result.posted += 1;
        result.postedIds.push(String(data));
        seenBots.add(candidate.bot);
      } else {
        result.skipped += 1;
      }
    } catch (err) {
      result.errors.push(
        `${candidate.bot}: ${err instanceof Error ? err.message : "publish_failed"}`,
      );
    }
  }

  return result;
}
