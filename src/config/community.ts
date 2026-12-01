/**
 * Presentation flag only. Server and database gates remain authoritative.
 * Community stays hidden unless explicitly enabled at build time.
 */
export const COMMUNITY_BUILD_ENABLED =
  (import.meta.env.VITE_COMMUNITY_ENABLED ?? "").trim().toLowerCase() === "true";

export const COMMUNITY_PATH = "/community";
export const COMMUNITY_ENTRY_LABEL = "Enter the SyNexus";

/** The members feed for crypto news, updates, and what’s new. */
export const THE_WIRE_NAME = "The Wire";
export const THE_WIRE_PLACEHOLDER = "Share crypto news, an update, or what’s new…";
export const THE_WIRE_EMPTY = "The Wire is quiet — post the first crypto update.";

export function isCommunityEnabled(): boolean {
  return COMMUNITY_BUILD_ENABLED;
}
