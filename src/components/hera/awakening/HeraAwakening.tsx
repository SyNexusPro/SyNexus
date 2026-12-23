import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { HeraHologram } from "../HeraHologram";
import { heraVoice } from "../../../lib/hera/HeraVoice";
import { detectHeraLowPerf, prefersReducedMotion } from "../../../lib/hera/hologramPerf";
import { respondToTitanMessage } from "../../../lib/titanConversation";
import { isTradingEnabled } from "../../../config/trading";
import {
  FIRST_RUN_PLAYLIST,
  lessonById,
  spokenLine,
} from "../../../lib/hera/awakening/registry";
import { matchShowMe } from "../../../lib/hera/awakening/showMe";
import { educationBrief, specialistForLesson } from "../../../lib/hera/awakening/specialists";
import {
  loadAwakeningProgress,
  markLessonComplete,
  saveAwakeningProgress,
} from "../../../lib/hera/awakening/progress";
import {
  HERA_AWAKENING_EVENT,
  type AwakeningProgress,
  type AwakeningStep,
  type ExperienceLevel,
} from "../../../lib/hera/awakening/types";
import { fetchProfile, getCurrentUser } from "../../../lib/supabaseData";
import {
  HERA_ONBOARDING_RELEASE_EVENT,
  HERA_WALKTHROUGH_OCCUPANCY_EVENT,
  isHeraWalkthroughOccupyingUi,
  queueHeraAwakeningAfterWalkthrough,
  releaseHeraOnboardingOverlays,
} from "../../../lib/heraOnboardingSequence";
import "./awakening.css";

type Phase = "closed" | "level" | "playing" | "paused";

type Cursor = { playlist: string[]; lessonIndex: number; stepIndex: number };

const EMPTY_CURSOR: Cursor = { playlist: [], lessonIndex: 0, stepIndex: 0 };

export function HeraAwakening() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const blockedBySecurityRoute =
    pathname.startsWith("/security") || pathname.startsWith("/reset-password");
  const [phase, setPhase] = useState<Phase>("closed");
  const [progress, setProgress] = useState<AwakeningProgress | null>(null);
  const [cursor, setCursor] = useState<Cursor>(EMPTY_CURSOR);
  const [levelChoice, setLevelChoice] = useState<ExperienceLevel>("beginner");
  const [caption, setCaption] = useState("");
  const [speaking, setSpeaking] = useState(false);
  const [textOnly, setTextOnly] = useState(false);
  const [name, setName] = useState<string | null>(null);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [spot, setSpot] = useState<{ top: number; left: number; width: number; height: number } | null>(null);
  const reduced = prefersReducedMotion() || detectHeraLowPerf();

  const lesson = lessonById(cursor.playlist[cursor.lessonIndex] ?? "");
  const step = lesson?.steps[cursor.stepIndex];
  const level = progress?.level ?? levelChoice;
  const guiding = phase === "playing" && Boolean(step?.route);

  useEffect(() => {
    const off = heraVoice.subscribe({ onSpeaking: setSpeaking });
    return () => {
      off();
      heraVoice.stop();
    };
  }, []);

  useEffect(() => {
    function stopIfHidden() {
      if (document.visibilityState === "hidden") {
        heraVoice.stop();
        setSpeaking(false);
      }
    }
    document.addEventListener("visibilitychange", stopIfHidden);
    window.addEventListener("pagehide", stopIfHidden);
    return () => {
      document.removeEventListener("visibilitychange", stopIfHidden);
      window.removeEventListener("pagehide", stopIfHidden);
    };
  }, []);

  useEffect(() => {
    function onStart(event: Event) {
      const detail = (event as CustomEvent<{ lessonId?: string; playlist?: string[] }>).detail;
      const playlist = detail?.playlist ?? (detail?.lessonId ? [detail.lessonId] : [...FIRST_RUN_PLAYLIST]);
      if (isHeraWalkthroughOccupyingUi()) {
        queueHeraAwakeningAfterWalkthrough();
        return;
      }
      setCursor({ playlist, lessonIndex: 0, stepIndex: 0 });
      setAnswer(null);
      setPhase("level");
    }
    function onOccupancy() {
      if (!isHeraWalkthroughOccupyingUi()) return;
      heraVoice.stop();
      setSpeaking(false);
      setPhase("closed");
      setSpot(null);
    }
    function onRelease() {
      heraVoice.stop();
      setSpeaking(false);
      setPhase("closed");
      setSpot(null);
    }
    window.addEventListener(HERA_AWAKENING_EVENT, onStart);
    window.addEventListener(HERA_WALKTHROUGH_OCCUPANCY_EVENT, onOccupancy);
    window.addEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    return () => {
      window.removeEventListener(HERA_AWAKENING_EVENT, onStart);
      window.removeEventListener(HERA_WALKTHROUGH_OCCUPANCY_EVENT, onOccupancy);
      window.removeEventListener(HERA_ONBOARDING_RELEASE_EVENT, onRelease);
    };
  }, []);

  useEffect(() => {
    if (phase === "closed") return;
    void loadAwakeningProgress()
      .then((loaded) => {
        setProgress(loaded);
        setLevelChoice(loaded.level);
      })
      .catch(() => {
        releaseHeraOnboardingOverlays();
        setPhase("closed");
      });
    void (async () => {
      try {
        const user = await getCurrentUser();
        if (!user) return;
        const profile = await fetchProfile(user.id);
        const first = profile?.display_name?.trim().split(/\s+/)[0];
        if (first) setName(first);
      } catch {
        /* name is optional; academy can continue */
      }
    })();
  }, [phase]);

  useEffect(() => {
    if ((phase !== "playing" && phase !== "paused") || !step) return;
    setCaption(step.caption);
    const route = step.route === "/trade" && !isTradingEnabled() ? undefined : step.route;
    if (route) navigate(route);
    let cancelled = false;
    const frame = window.setTimeout(() => {
      if (cancelled || !step.highlight) {
        setSpot(null);
        return;
      }
      const node = document.querySelector(step.highlight);
      if (!(node instanceof HTMLElement)) {
        setSpot(null);
        return;
      }
      node.scrollIntoView({ block: "center", behavior: reduced ? "auto" : "smooth" });
      const rect = node.getBoundingClientRect();
      setSpot({ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12 });
    }, 500);
    return () => {
      cancelled = true;
      window.clearTimeout(frame);
    };
  }, [phase, cursor.lessonIndex, cursor.stepIndex, step, navigate, reduced]);

  useEffect(() => {
    if (phase !== "playing") return;
    function onPointer(event: Event) {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (target instanceof Element && target.closest(".hera-awakening__panel, .hera-awakening__stage")) return;
      if (heraVoice.isSpeaking()) heraVoice.stop();
    }
    window.addEventListener("pointerdown", onPointer, true);
    return () => window.removeEventListener("pointerdown", onPointer, true);
  }, [phase]);

  function close() {
    heraVoice.stop();
    setPhase("closed");
    setSpot(null);
  }

  function say(next: AwakeningStep | undefined, nextLevel = level) {
    if (!next || textOnly) return;
    heraVoice.stop();
    void heraVoice.speak(spokenLine(next, nextLevel, name)).catch(() => {
      setSpeaking(false);
    });
  }

  useEffect(() => {
    if (phase === "closed") return;
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase]);

  function begin(nextLevel: ExperienceLevel) {
    const next = {
      ...(progress ?? { level: nextLevel, completedLessons: [], awakeningCompleted: false }),
      level: nextLevel,
    };
    setProgress(next);
    void saveAwakeningProgress(next);
    setPhase("playing");
    say(lessonById(cursor.playlist[0] ?? "")?.steps[0], nextLevel);
  }

  async function continueLesson() {
    if (!lesson || !step) {
      close();
      return;
    }
    if (!progress) {
      close();
      return;
    }
    heraVoice.stop();
    const nextStep = lesson.steps[cursor.stepIndex + 1];
    if (nextStep) {
      setCursor({ ...cursor, stepIndex: cursor.stepIndex + 1 });
      setPhase("playing");
      say(nextStep);
      return;
    }
    const saved = markLessonComplete(progress, lesson.id);
    setProgress(saved);
    await saveAwakeningProgress(saved);
    const nextLesson = lessonById(cursor.playlist[cursor.lessonIndex + 1] ?? "");
    if (nextLesson) {
      setCursor({ ...cursor, lessonIndex: cursor.lessonIndex + 1, stepIndex: 0 });
      setPhase("playing");
      say(nextLesson.steps[0]);
      return;
    }
    close();
  }

  async function ask(text: string) {
    const show = matchShowMe(text);
    if (show) {
      heraVoice.stop();
      const nextLesson = lessonById(show);
      const specialist = specialistForLesson(show);
      setCursor({ playlist: [show], lessonIndex: 0, stepIndex: 0 });
      setPhase("playing");
      setAnswer(
        `I'll show you on the live screen. My ${specialist.label} specialist prepared this under me. This lesson cannot move funds or change security settings.`,
      );
      say(nextLesson?.steps[0]);
      return;
    }
    const taught = educationBrief(text, level);
    if (taught) {
      heraVoice.stop();
      setSpeaking(false);
      setAnswer(taught.answer);
      setCaption(taught.answer);
      if (!textOnly) void heraVoice.speak(taught.answer);
      return;
    }
    heraVoice.stop();
    setSpeaking(false);
    try {
      const reply = await respondToTitanMessage(
        text,
        {
          operatorName: name ?? "there",
          titanBotName: "Hera",
          alertCount: 0,
          watchlistCount: 0,
          plan: "FREE",
          daysSinceLastVisit: 0,
          tokens: [],
          feedSource: "mock",
        },
        [],
      );
      setAnswer(reply);
      setCaption(reply);
      if (!textOnly) void heraVoice.speak(reply);
    } catch {
      setAnswer("I couldn't reach my full answer just now. You can continue the lesson.");
    }
  }

  if (blockedBySecurityRoute || phase === "closed") return null;

  const tradeClosed = step?.route === "/trade" && !isTradingEnabled();

  return (
    <div
      className={`hera-awakening${guiding ? " hera-awakening--guide" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-label="CrYpt Academy"
    >
      <button type="button" className="hera-awakening__close" aria-label="Close" onClick={close}>
        ×
      </button>
      {reduced ? null : <div className="hera-awakening__particles" aria-hidden />}
      {spot ? <div className="hera-awakening__spot" style={spot} aria-hidden /> : null}
      <div className={`hera-awakening__stage${guiding ? " hera-awakening__stage--dock" : ""}`}>
        <HeraHologram isActive state={speaking ? "speaking" : "idle"} emotion="neutral" reducedMotion={reduced} />
      </div>
      <div className="hera-awakening__panel">
        <p className="hera-awakening__kicker">
          {lesson
            ? `${lesson.title} · ${specialistForLesson(lesson.id).label} under Hera`
            : "Hera"}
        </p>
        <p className="hera-awakening__caption" aria-live="polite">
          {caption || lesson?.summary || "Choose how Hera should teach, then start."}
        </p>
        {step?.simulation ? <p className="hera-awakening__note">Simulation. No funds move.</p> : null}
        {step?.unavailable ? <p className="hera-awakening__note">{step.unavailable}</p> : null}
        {tradeClosed ? (
          <p className="hera-awakening__note">The trade screen is not enabled in this build. No order will be placed.</p>
        ) : null}
        {answer ? <p className="hera-awakening__note">{answer}</p> : null}
        {phase === "level" ? (
          <div className="hera-awakening__levels">
            {(["beginner", "intermediate", "advanced"] as ExperienceLevel[]).map((choice) => (
              <button
                key={choice}
                type="button"
                aria-pressed={levelChoice === choice}
                className={levelChoice === choice ? "" : "is-quiet"}
                onClick={() => setLevelChoice(choice)}
              >
                {choice[0]!.toUpperCase() + choice.slice(1)}
              </button>
            ))}
            <button type="button" onClick={() => begin(levelChoice)}>Start Experience</button>
            <button type="button" className="is-quiet" onClick={close}>Skip</button>
          </div>
        ) : (
          <div className="hera-awakening__controls">
            <button
              type="button"
              onClick={() => {
                if (phase === "paused") {
                  setPhase("playing");
                  say(step);
                  return;
                }
                heraVoice.stop();
                setPhase("paused");
              }}
            >
              {phase === "paused" ? "Resume" : "Pause"}
            </button>
            <button type="button" onClick={() => void continueLesson()}>Continue</button>
            <button
              type="button"
              onClick={() => {
                heraVoice.stop();
                setCursor({ ...cursor, lessonIndex: 0, stepIndex: 0 });
                setPhase("playing");
                say(lessonById(cursor.playlist[0] ?? "")?.steps[0]);
              }}
            >
              Replay
            </button>
            <button
              type="button"
              className="is-quiet"
              onClick={() => {
                heraVoice.stop();
                setTextOnly((value) => !value);
              }}
            >
              {textOnly ? "Voice on" : "Text only"}
            </button>
            <button type="button" className="is-quiet" onClick={close}>Skip</button>
          </div>
        )}
        <form
          className="hera-awakening__ask"
          onSubmit={(event) => {
            event.preventDefault();
            const text = question.trim();
            if (!text) return;
            setQuestion("");
            void ask(text);
          }}
        >
          <input
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            aria-label="Ask Hera"
            placeholder="Ask Hera to break anything down…"
          />
          <button type="submit">Ask</button>
        </form>
      </div>
    </div>
  );
}

export function startHeraAwakening(lessonId?: string): void {
  window.dispatchEvent(
    new CustomEvent(HERA_AWAKENING_EVENT, {
      detail: lessonId ? { lessonId } : { playlist: [...FIRST_RUN_PLAYLIST] },
    }),
  );
}
