import type { SupabaseClient } from "@supabase/supabase-js";
import { WIRE_BOTS } from "./bots.js";
import { publishWireCandidates, type WirePublishResult } from "./publish.js";
import { collectWireCandidates } from "./sources.js";

export type WireDeskRun = {
  ok: boolean;
  bots: typeof WIRE_BOTS;
  candidates: number;
  publish: WirePublishResult;
};

/** Run all five Wire desk jobs once: find leads, post new ones to The Wire. */
export async function runWireDesk(
  admin: SupabaseClient,
  fetchImpl: typeof fetch = fetch,
): Promise<WireDeskRun> {
  const candidates = await collectWireCandidates(fetchImpl);
  const publish = await publishWireCandidates(admin, candidates, { maxPosts: 5 });
  return {
    ok: publish.errors.length === 0,
    bots: WIRE_BOTS,
    candidates: candidates.length,
    publish,
  };
}
