import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import { HERA_WALKTHROUGH_EVENT, HERA_WALKTHROUGH_SCENES } from "../config/heraWalkthrough";
import { useTitanChatOpen, useTitanLoginOpen } from "../hooks/useTitanChatOpen";
import { HeraHologramPortrait } from "./hera/HeraHologramPortrait";
import { HeraWalkthroughVisuals } from "./HeraWalkthroughVisuals";
import {
  dismissHeraWalkthroughInvite,
  hasHeraWalkthroughInvite,
  markHeraWalkthroughComplete,
} from "../lib/heraWalkthrough";
import {
  HERA_ONBOARDING_RELEASE_EVENT,
  clearQueuedHeraAwakening,
  releaseHeraOnboardingOverlays,
  setHeraWalkthroughPlaying,
  startQueuedHeraAwakeningIfIdle,
} from "../lib/heraOnboardingSequence";
import { openTitanChat } from "../lib/openOracleLogin";
import { heraVoice } from "../lib/hera/HeraVoice";
import { unlockTitanSpeech } from "../lib/titanVoice";
import { markOnboardingTourComplete, startInteractiveOnboardingTour } from "../lib/onboardingTour";

type Mode = "hidden" | "invite" | "playing";

export function HeraWalkthrough() {
  const { pathname } = useLocation();
  const heraChatOpen = useTitanChatOpen();
  const loginSheetOpen = useTitanLoginOpen();
  const blockedBySecurityRoute =
    pathname.startsWith("/security") || pathname.startsWith("/reset-password");
  const [mode, setMode] = useState<Mode>("hidden");
  const [index, setIndex] = useState(0);
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);
  const indexRef = useRef(0);
  const cancelledRef = useRef(false);
  const speechWatchRef = useRef<number | null>(null);

  const scene = HERA_WALKTHROUGH_SCENES[index] ?? HERA_WALKTHROUGH_SCENES[0];
  const total = HERA_WALKTHROUGH_SCENES.length;
  const progress = ((index + 1) / total) * 100;

  const clearSpeechWatch = useCallback(() => {
    if (speechWatchRef.current != null) {
      window.clearTimeout(speechWatchRef.current);
      speechWatchRef.current = null;
    }
  }, []);

  const stopVoice = useCallback(() => {
    clearSpeechWatch();
    speakingRef.current = false;
    setSpeaking(false);
    try {
      heraVoice.stop();
    } catch {
      /* voice must never trap the overlay */
    }
  }, [clearSpeechWatch]);

  const leaveWalkthrough = useCallback(
    (startAcademy: boolean) => {
      cancelledRef.current = true;
      stopVoice();
      markHeraWalkthroughComplete();
      markOnboardingTourComplete();
      dismissHeraWalkthroughInvite();
      setHeraWalkthroughPlaying(false);
      setMode("hidden");
      if (startAcademy) startQueuedHeraAwakeningIfIdle();
    },
    [stopVoice],
  );

  const finish = useCallback(() => {
    leaveWalkthrough(true);
  }, [leaveWalkthrough]);

  const skip = useCallback(() => {
    clearQueuedHeraAwakening();
    leaveWalkthrough(false);
  }, [leaveWalkthrough]);

  const failOpen = useCallback(() => {
    cancelledRef.current = true;
    stopVoice();
    setMode("hidden");
    releaseHeraOnboardingOverlays();
  }, [stopVoice]);

  useEffect(() => {
    const syncInvite = () => {
      if (hasHeraWalkthroughInvite()) setMode((m) => (m === "playing" ? m : "invite"));
      else setMode((m) => (m === "invite" ? "hidden" : m));
    };
    const onEvent = (event: Event) => {
      const detail = (event as CustomEvent<{ start?: boolean }>).detail;
      if (detail?.start) {
        cancelledRef.current = false;
        setIndex(0);
        indexRef.current = 0;
        setHeraWalkthroughPlaying(true);
        setMode("playing");
        dismissHeraWalkthroughInvite();
        return;
      }
      syncInvite();
    };
    const onRelease = () => {
      cancelledRef.current = true;
      stopVoice();
      setHeraWalkthroughPlaying(false);
      setMode("hidden");
    };
    syncInvite();
    window.addEventListener(HERA_WALKTHROUGH_EVENT, onEvent as EventListener);
    window.addEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    return () => {
      window.removeEventListener(HERA_WALKTHROUGH_EVENT, onEvent as EventListener);
      window.removeEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    };
  }, [stopVoice]);

  const speakScene = useCallback(
    (at: number) => {
      const next = HERA_WALKTHROUGH_SCENES[at];
      if (!next || cancelledRef.current) return;
      stopVoice();
      try {
        unlockTitanSpeech();
      } catch {
        /* continue with captions if speech unlock fails */
      }
      speakingRef.current = true;
      setSpeaking(true);
      const advance = () => {
        speakingRef.current = false;
        setSpeaking(false);
        if (cancelledRef.current) return;
        window.setTimeout(() => {
          if (cancelledRef.current || speakingRef.current) return;
          if (indexRef.current !== at) return;
          if (at >= HERA_WALKTHROUGH_SCENES.length - 1) {
            finish();
            return;
          }
          const n = at + 1;
          indexRef.current = n;
          setIndex(n);
        }, 700);
      };
      const speak = () => {
        const unsub = heraVoice.subscribe({
          onSpeaking: (on) => {
            if (on) {
              speakingRef.current = true;
              setSpeaking(true);
              return;
            }
            if (!speakingRef.current) return;
            unsub();
            advance();
          },
        });
        void heraVoice
          .unlock()
          .then(() => heraVoice.speak(next.speak))
          .catch(() => {
            unsub();
            speakingRef.current = false;
            setSpeaking(false);
          });
        speechWatchRef.current = window.setTimeout(() => {
          if (cancelledRef.current) return;
          if (heraVoice.isSpeaking() || speakingRef.current) return;
          unsub();
          advance();
        }, 8000);
      };
      speak();
    },
    [finish, stopVoice],
  );

  useEffect(() => {
    if (mode !== "playing") {
      setHeraWalkthroughPlaying(false);
      return;
    }
    setHeraWalkthroughPlaying(true);
    indexRef.current = index;
    speakScene(index);
    return () => stopVoice();
  }, [mode, index, speakScene, stopVoice]);

  useEffect(() => {
    if (mode === "hidden") return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        skip();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, skip]);

  const go = (next: number) => {
    if (next < 0) return;
    if (next >= total) {
      finish();
      return;
    }
    cancelledRef.current = false;
    indexRef.current = next;
    setIndex(next);
  };

  /**
   * "Not now" / X close: immediately release the whole onboarding sequence
   * without waiting for any API, voice service, or database response.
   */
  const declineInvite = () => {
    cancelledRef.current = true;
    setHeraWalkthroughPlaying(false);
    setMode("hidden");
    releaseHeraOnboardingOverlays();
    stopVoice();
  };

  /**
   * "Full Tour": close the welcome modal immediately and launch Hera's
   * interactive narrated spotlight tour over the live application buttons.
   */
  const startFullTour = () => {
    cancelledRef.current = true;
    setHeraWalkthroughPlaying(false);
    setMode("hidden");
    clearQueuedHeraAwakening();
    markHeraWalkthroughComplete();
    dismissHeraWalkthroughInvite();
    try {
      unlockTitanSpeech();
    } catch {
      /* voice is optional and must never block the tour */
    }
    startInteractiveOnboardingTour();
  };

  /**
   * "Start with Hera": dismiss onboarding immediately and open Hera's
   * conversation interface without waiting on any external API.
   */
  const startWithHera = () => {
    cancelledRef.current = true;
    setHeraWalkthroughPlaying(false);
    setMode("hidden");
    releaseHeraOnboardingOverlays();
    stopVoice();
    openTitanChat();
  };

  const blockedByActiveSheet = mode === "invite" && (heraChatOpen || loginSheetOpen);
  if (blockedBySecurityRoute || blockedByActiveSheet || mode === "hidden" || typeof document === "undefined") {
    return null;
  }

  try {
    if (mode === "invite") {
      return createPortal(
        <aside className="hera-walk-invite" role="dialog" aria-modal="false" aria-label="Hera welcome onboarding">
          <button type="button" className="hera-walk__close" aria-label="Close" onClick={declineInvite}>
            ×
          </button>
          <div className="hera-walk-invite__copy">
            <p className="hera-walk-invite__eyebrow">Hera</p>
            <p className="hera-walk-invite__title">Welcome to SyNexus</p>
            <p className="hera-walk-invite__body">
              Take a quick interactive tour of the live buttons with Hera, jump straight into Hera chat, or explore on your own.
            </p>
          </div>
          <div className="hera-walk-invite__actions">
            <button type="button" className="hera-walk-invite__btn hera-walk-invite__btn--ghost" onClick={declineInvite}>
              Not Now
            </button>
            <button type="button" className="hera-walk-invite__btn hera-walk-invite__btn--secondary" onClick={startWithHera}>
              Start with Hera
            </button>
            <button type="button" className="hera-walk-invite__btn hera-walk-invite__btn--primary" onClick={startFullTour}>
              Full Tour
            </button>
          </div>
        </aside>,
        document.body,
      );
    }

    return createPortal(
      <div className="hera-walk" role="dialog" aria-modal="true" aria-labelledby="hera-walk-title">
        <button type="button" className="hera-walk__close" aria-label="Close" onClick={skip}>
          ×
        </button>
        <div className="hera-walk__stage">
          <div className="hera-walk__hera" aria-hidden={!speaking}>
            <HeraHologramPortrait
              state={speaking ? "speaking" : "idle"}
              isActive
              emotion="neutral"
              audioLevel={speaking ? 0.45 : 0.08}
              viseme={speaking ? "aa" : "sil"}
            />
          </div>
          <div className="hera-walk__panel">
            <p className="hera-walk__eyebrow">
              {index + 1} / {total}
            </p>
            <h1 id="hera-walk-title" className="hera-walk__title">
              {scene.title}
            </h1>
            <p className="hera-walk__caption">{scene.caption}</p>
            <div className="hera-walk__visual">
              <HeraWalkthroughVisuals visual={scene.visual} />
            </div>
            <p className="hera-walk__script">{scene.speak}</p>
            <div className="hera-walk__progress" aria-hidden>
              <span style={{ width: `${progress}%` }} />
            </div>
            <div className="hera-walk__actions">
              <button type="button" className="hera-walk__btn hera-walk__btn--ghost" onClick={skip}>
                Skip tour
              </button>
              <div className="hera-walk__nav">
                <button type="button" className="hera-walk__btn" disabled={index === 0} onClick={() => go(index - 1)}>
                  Back
                </button>
                <button type="button" className="hera-walk__btn hera-walk__btn--primary" onClick={() => go(index + 1)}>
                  {index >= total - 1 ? "Finish" : "Continue"}
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>,
      document.body,
    );
  } catch {
    failOpen();
    return null;
  }
}
