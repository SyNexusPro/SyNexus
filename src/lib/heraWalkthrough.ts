import {
  HERA_WALKTHROUGH_DONE_KEY,
  HERA_WALKTHROUGH_EVENT,
  HERA_WALKTHROUGH_INVITE_KEY,
} from "../config/heraWalkthrough";

export function hasHeraWalkthroughBeenShown(): boolean {
  try {
    return localStorage.getItem(HERA_WALKTHROUGH_DONE_KEY) === "1";
  } catch {
    return false;
  }
}

export function markHeraWalkthroughComplete(): void {
  try {
    localStorage.setItem(HERA_WALKTHROUGH_DONE_KEY, "1");
    localStorage.removeItem(HERA_WALKTHROUGH_INVITE_KEY);
  } catch {
    /* ignore */
  }
}

/** After signup: show an invite chip — never auto-hijack the UI. */
export function queueHeraWalkthroughInvite(): void {
  if (hasHeraWalkthroughBeenShown()) return;
  try {
    localStorage.setItem(HERA_WALKTHROUGH_INVITE_KEY, "1");
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HERA_WALKTHROUGH_EVENT));
  }
}

export function hasHeraWalkthroughInvite(): boolean {
  if (hasHeraWalkthroughBeenShown()) return false;
  try {
    return localStorage.getItem(HERA_WALKTHROUGH_INVITE_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissHeraWalkthroughInvite(): void {
  try {
    localStorage.removeItem(HERA_WALKTHROUGH_INVITE_KEY);
  } catch {
    /* ignore */
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(HERA_WALKTHROUGH_EVENT));
  }
}

export function startHeraWalkthrough(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(HERA_WALKTHROUGH_EVENT, { detail: { start: true } }));
}
