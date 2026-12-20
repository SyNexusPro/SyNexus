import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { getOnboardingSteps } from "../config/onboardingTour";
import { useTitanChatOpen, useTitanLoginOpen } from "../hooks/useTitanChatOpen";
import { isNativeAndroid } from "../lib/bootExperience";
import { HERA_ONBOARDING_RELEASE_EVENT } from "../lib/heraOnboardingSequence";
import {
  clearWelcomeReplay,
  hasWelcomeReplay,
  isOnboardingTourRoute,
  markOnboardingTourComplete,
  ONBOARDING_INTERACTIVE_START_EVENT,
  ONBOARDING_REPLAY_EVENT,
  shouldAutoStartOnboardingTour,
  wantsForcedOnboardingTour,
} from "../lib/onboardingTour";
import { isSynexusBootComplete, subscribeSynexusBootComplete } from "../lib/synexusBootComplete";
import { speakTitan, stopTitanSpeech } from "../lib/titanVoice";

const PAD = 8;
const HOLE_RADIUS = 14;
const MAX_FIND_ATTEMPTS = 15;

type Hole = { top: number; left: number; width: number; height: number };

function padRect(r: DOMRect): Hole {
  return {
    top: Math.max(0, r.top - PAD),
    left: Math.max(0, r.left - PAD),
    width: r.width + PAD * 2,
    height: r.height + PAD * 2,
  };
}

function readTargetHole(id: string | null): Hole | null {
  if (!id || typeof document === "undefined") return null;
  const el = document.querySelector<HTMLElement>(`[data-tour="${id}"]`);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width < 2 || r.height < 2) return null;
  return padRect(r);
}

function stopNarrationSafely(): void {
  try {
    stopTitanSpeech();
  } catch {
    /* voice must never block dismissal */
  }
}

export function OnboardingTour() {
  const location = useLocation();
  const navigate = useNavigate();
  const heraOpen = useTitanChatOpen();
  const loginOpen = useTitanLoginOpen();
  const blockedBySecurityRoute =
    location.pathname.startsWith("/security") || location.pathname.startsWith("/reset-password");
  const [bootDone, setBootDone] = useState(() => isSynexusBootComplete());
  const [active, setActive] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [hole, setHole] = useState<Hole | null>(null);
  const [listenVisible, setListenVisible] = useState(true);
  /** Compact = first-run 3-step; full = Full Tour / replay / ?tour=1 */
  const [compact, setCompact] = useState(false);
  const findRef = useRef(0);

  const steps = useMemo(
    () => getOnboardingSteps({ android: isNativeAndroid(), listenVisible, compact }),
    [listenVisible, compact],
  );
  const step = steps[stepIndex] ?? steps[0];
  const paused = heraOpen || loginOpen;

  const startedRef = useRef(false);
  const [replayNonce, setReplayNonce] = useState(0);

  const finish = useCallback(() => {
    stopNarrationSafely();
    markOnboardingTourComplete();
    try {
      if (wantsForcedOnboardingTour()) {
        const url = new URL(window.location.href);
        url.searchParams.delete("tour");
        window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
      }
    } catch {
      /* ignore URL cleanup errors */
    }
    setActive(false);
    setHole(null);
  }, []);

  useEffect(() => {
    if (bootDone) return;
    return subscribeSynexusBootComplete(() => setBootDone(true));
  }, [bootDone]);

  useEffect(() => {
    const onReplay = () => {
      startedRef.current = false;
      setReplayNonce((value) => value + 1);
    };
    const onInteractiveStart = () => {
      startedRef.current = true;
      clearWelcomeReplay();
      setListenVisible(Boolean(document.querySelector('[data-tour="nav-listen"]')));
      setCompact(false);
      setStepIndex(0);
      setActive(true);
    };
    const onRelease = () => {
      stopNarrationSafely();
      setActive(false);
      setHole(null);
    };
    window.addEventListener(ONBOARDING_REPLAY_EVENT, onReplay);
    window.addEventListener(ONBOARDING_INTERACTIVE_START_EVENT, onInteractiveStart);
    window.addEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    return () => {
      window.removeEventListener(ONBOARDING_REPLAY_EVENT, onReplay);
      window.removeEventListener(ONBOARDING_INTERACTIVE_START_EVENT, onInteractiveStart);
      window.removeEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    };
  }, []);

  useEffect(() => {
    if (!bootDone || startedRef.current || blockedBySecurityRoute) return;
    if (!isOnboardingTourRoute(location.pathname)) return;
    const forced = wantsForcedOnboardingTour() || hasWelcomeReplay();
    const auto = shouldAutoStartOnboardingTour();
    if (!forced && !auto) return;
    const timer = window.setTimeout(() => {
      if (startedRef.current) return;
      startedRef.current = true;
      clearWelcomeReplay();
      setListenVisible(Boolean(document.querySelector('[data-tour="nav-listen"]')));
      setCompact(!forced);
      setActive(true);
      setStepIndex(0);
    }, 450);
    return () => window.clearTimeout(timer);
  }, [bootDone, blockedBySecurityRoute, location.pathname, replayNonce]);

  const go = useCallback(
    (next: number) => {
      stopNarrationSafely();
      if (next >= steps.length) {
        finish();
        return;
      }
      setStepIndex(Math.max(0, next));
    },
    [finish, steps.length],
  );

  useEffect(() => {
    if (!active || blockedBySecurityRoute || !step?.route) return;
    if (location.pathname !== step.route) navigate(step.route);
  }, [active, blockedBySecurityRoute, step?.route, location.pathname, navigate]);

  // Optional non-blocking Hera voice narration per step (never traps UI if unavailable).
  useEffect(() => {
    if (!active || paused || blockedBySecurityRoute || !step) return;
    const timer = window.setTimeout(() => {
      try {
        speakTitan(`${step.title}. ${step.body}`);
      } catch {
        /* continue silently if voice is unavailable */
      }
    }, 80);
    return () => {
      window.clearTimeout(timer);
      stopNarrationSafely();
    };
  }, [active, paused, blockedBySecurityRoute, step]);

  // Escape always closes immediately without waiting for anything.
  useEffect(() => {
    if (!active) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        finish();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, finish]);

  useEffect(() => {
    if (!active || paused || blockedBySecurityRoute || !step) return;
    let alive = true;
    let attempts = 0;
    let retryTimer: number | null = null;
    const token = ++findRef.current;

    const tick = () => {
      if (!alive || token !== findRef.current) return;
      const next = readTargetHole(step.target);
      setHole(next);
      if (step.target && !next && attempts < MAX_FIND_ATTEMPTS) {
        attempts += 1;
        retryTimer = window.setTimeout(tick, 80);
      }
    };

    try {
      const el = step.target ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`) : null;
      el?.scrollIntoView({ block: "center", inline: "nearest", behavior: "auto" });
    } catch {
      /* ignore scroll errors */
    }
    tick();

    const onMove = () => {
      if (!alive) return;
      setHole(readTargetHole(step.target));
    };
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      alive = false;
      if (retryTimer != null) window.clearTimeout(retryTimer);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [active, paused, blockedBySecurityRoute, step]);

  if (!active || !step || blockedBySecurityRoute || typeof document === "undefined") return null;

  const last = stepIndex === steps.length - 1;
  const viewH = typeof window !== "undefined" ? window.innerHeight : 800;
  const estimatedCardH = 240;
  let cardStyle: { top?: number; bottom?: number } | undefined;
  if (hole) {
    const spaceBelow = viewH - (hole.top + hole.height);
    const spaceAbove = hole.top;
    if (spaceBelow >= estimatedCardH) {
      cardStyle = { top: Math.max(16, Math.min(viewH - estimatedCardH, hole.top + hole.height + 12)) };
    } else if (spaceAbove >= estimatedCardH) {
      cardStyle = { bottom: Math.max(16, Math.min(viewH - estimatedCardH, viewH - hole.top + 12)) };
    } else {
      // Highlighted target fills most of the screen: dock safely inside the viewport.
      cardStyle = { bottom: 24 };
    }
  }

  return createPortal(
    <div className="onboarding-tour" role="dialog" aria-modal="false" aria-labelledby="onboarding-tour-title">
      {paused ? (
        <div className="onboarding-tour__paused">
          <p>Hera tour paused — finish here, then we’ll pick back up.</p>
          <button type="button" className="onboarding-tour__skip" onClick={finish}>
            Skip tour
          </button>
        </div>
      ) : (
        <>
          {hole ? (
            <>
              <div className="onboarding-tour__shade" style={{ top: 0, left: 0, right: 0, height: hole.top }} />
              <div className="onboarding-tour__shade" style={{ top: hole.top + hole.height, left: 0, right: 0, bottom: 0 }} />
              <div className="onboarding-tour__shade" style={{ top: hole.top, left: 0, width: hole.left, height: hole.height }} />
              <div className="onboarding-tour__shade" style={{ top: hole.top, left: hole.left + hole.width, right: 0, height: hole.height }} />
              <div
                className="onboarding-tour__ring"
                style={{
                  top: hole.top,
                  left: hole.left,
                  width: hole.width,
                  height: hole.height,
                  borderRadius: HOLE_RADIUS,
                }}
              />
            </>
          ) : (
            <div className="onboarding-tour__shade onboarding-tour__shade--full" />
          )}

          <div className={`onboarding-tour__card${hole ? "" : " onboarding-tour__card--center"}`} style={cardStyle}>
            <button type="button" className="onboarding-tour__close" aria-label="Close" onClick={finish}>
              ×
            </button>
            <p className="onboarding-tour__eyebrow">
              Hera · {stepIndex + 1} / {steps.length}
            </p>
            <h2 id="onboarding-tour-title">{step.title}</h2>
            <p className="onboarding-tour__body">{step.body}</p>
            {step.interactHint ? <p className="onboarding-tour__hint">{step.interactHint}</p> : null}
            <div className="onboarding-tour__actions">
              <button type="button" className="onboarding-tour__skip" onClick={finish}>
                Skip tour
              </button>
              <div className="onboarding-tour__nav">
                {stepIndex > 0 ? (
                  <button type="button" className="onboarding-tour__btn" onClick={() => go(stepIndex - 1)}>
                    Back
                  </button>
                ) : null}
                <button
                  type="button"
                  className="onboarding-tour__btn onboarding-tour__btn--primary"
                  onClick={() => go(stepIndex + 1)}
                >
                  {last ? "Done" : "Next"}
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>,
    document.body,
  );
}
