import { FIRST_RUN_PLAYLIST } from "./hera/awakening/registry";
import { HERA_AWAKENING_EVENT } from "./hera/awakening/types";
import {
  dismissHeraWalkthroughInvite,
  hasHeraWalkthroughInvite,
  markHeraWalkthroughComplete,
} from "./heraWalkthrough";
import { markOnboardingTourComplete } from "./onboardingTour";

export const HERA_ONBOARDING_RELEASE_EVENT = "synexus-hera-onboarding-release";
export const HERA_WALKTHROUGH_OCCUPANCY_EVENT = "synexus-hera-walkthrough-occupancy";
export const HERA_AWAKENING_AFTER_WALKTHROUGH_KEY = "synexus_hera_awakening_after_walkthrough";
export const HERA_SIGNUP_DEMO_DONE_KEY = "synexus_hera_signup_demo_done";
export const HERA_SIGNUP_DEMO_PENDING_KEY = "synexus_hera_signup_demo_pending";

let walkthroughPlaying = false;

function dispatch(name: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(name));
}

export function isHeraWalkthroughPlaying(): boolean {
  return walkthroughPlaying;
}

/** True while the welcome invite or the cinematic walkthrough owns the screen. */
export function isHeraWalkthroughOccupyingUi(): boolean {
  return walkthroughPlaying || hasHeraWalkthroughInvite();
}

export function setHeraWalkthroughPlaying(playing: boolean): void {
  walkthroughPlaying = playing;
  dispatch(HERA_WALKTHROUGH_OCCUPANCY_EVENT);
}

export function queueHeraAwakeningAfterWalkthrough(): void {
  try {
    localStorage.setItem(HERA_AWAKENING_AFTER_WALKTHROUGH_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function hasQueuedHeraAwakening(): boolean {
  try {
    return localStorage.getItem(HERA_AWAKENING_AFTER_WALKTHROUGH_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearQueuedHeraAwakening(): void {
  try {
    localStorage.removeItem(HERA_AWAKENING_AFTER_WALKTHROUGH_KEY);
  } catch {
    /* ignore */
  }
}

/** Start CrYpt Academy only after the welcome invite and walkthrough have left the screen. */
export function startQueuedHeraAwakeningIfIdle(): boolean {
  if (typeof window === "undefined") return false;
  if (isHeraWalkthroughOccupyingUi()) return false;
  if (!hasQueuedHeraAwakening()) return false;
  clearQueuedHeraAwakening();
  window.dispatchEvent(
    new CustomEvent(HERA_AWAKENING_EVENT, { detail: { playlist: [...FIRST_RUN_PLAYLIST] } }),
  );
  return true;
}

/** Drop every onboarding overlay so the customer can enter SyNexus immediately. */
export function releaseHeraOnboardingOverlays(): void {
  walkthroughPlaying = false;
  clearQueuedHeraAwakening();
  try {
    markHeraWalkthroughComplete();
    localStorage.setItem(HERA_SIGNUP_DEMO_DONE_KEY, "1");
    localStorage.removeItem(HERA_SIGNUP_DEMO_PENDING_KEY);
  } catch {
    /* ignore */
  }
  markOnboardingTourComplete();
  try {
    dismissHeraWalkthroughInvite();
  } catch {
    /* ignore */
  }
  try {
    if (typeof document !== "undefined" && document.body?.style?.overflow === "hidden") {
      document.body.style.overflow = "";
    }
  } catch {
    /* ignore */
  }
  dispatch(HERA_ONBOARDING_RELEASE_EVENT);
  dispatch(HERA_WALKTHROUGH_OCCUPANCY_EVENT);
}
