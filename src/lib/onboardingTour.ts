import { ONBOARDING_TOUR_KEY, ONBOARDING_TOUR_VOICE_KEY } from "../config/onboardingTour";

export function readOnboardingTourVoice(): boolean | null {
  try {
    const v = localStorage.getItem(ONBOARDING_TOUR_VOICE_KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
}

export function saveOnboardingTourVoice(on: boolean): void {
  try {
    localStorage.setItem(ONBOARDING_TOUR_VOICE_KEY, on ? "1" : "0");
  } catch {
    /* ignore */
  }
}

export function hasCompletedOnboardingTour(): boolean {
  try {
    return localStorage.getItem(ONBOARDING_TOUR_KEY) === "1";
  } catch {
    return false;
  }
}

export function markOnboardingTourComplete(): void {
  try {
    localStorage.setItem(ONBOARDING_TOUR_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function wantsForcedOnboardingTour(): boolean {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("tour") === "1";
}

/** Spotlight tour no longer auto-starts — Hera's opt-in walkthrough replaced it. */
export function shouldAutoStartOnboardingTour(): boolean {
  return false;
}

const REPLAY_KEY = "synexus_onboarding_replay";
export const ONBOARDING_REPLAY_EVENT = "synexus-onboarding-replay";
export const ONBOARDING_INTERACTIVE_START_EVENT = "synexus-onboarding-interactive-start";

/** Starts Hera's interactive narrated walkthrough that highlights real app buttons. */
export function startInteractiveOnboardingTour(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ONBOARDING_INTERACTIVE_START_EVENT));
}

export function requestWelcomeReplay(): void {
  startInteractiveOnboardingTour();
}

export function hasWelcomeReplay(): boolean {
  try {
    return sessionStorage.getItem(REPLAY_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearWelcomeReplay(): void {
  try {
    sessionStorage.removeItem(REPLAY_KEY);
  } catch {
    /* ignore */
  }
}

/** Public legal pages — never auto-start or hijack the tour here. */
const PUBLIC_PREFIXES = [
  "/terms",
  "/privacy",
  "/disclaimer",
  "/account-deletion",
  "/data-deletion",
  "/refund-policy",
  "/pricing",
  "/welcome",
  "/faq",
  "/contact",
  "/about",
  "/trust",
];

export function isOnboardingTourRoute(pathname: string): boolean {
  return !PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}
