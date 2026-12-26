import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation } from "react-router-dom";
import {
  HERA_SIGNUP_WALKTHROUGH_EVENT,
  hasPendingHeraSignupWalkthrough,
  markHeraSignupDemoComplete,
} from "../lib/heraSignupDemo";
import { openTitanChat } from "../lib/openOracleLogin";
import { heraVoice } from "../lib/hera/HeraVoice";
import { unlockTitanSpeech } from "../lib/titanVoice";
import "./HeraSignupWalkthrough.css";

type SlideId = "hera" | "synscan" | "alexis" | "wallet" | "launch";

type Slide = {
  id: SlideId;
  badge: string;
  title: string;
  lead: string;
  points: readonly string[];
  spoken: string;
};

const SLIDES: readonly Slide[] = [
  {
    id: "hera",
    badge: "01 · Meet Hera",
    title: "Your Executive Intelligence",
    lead: "I'm Hera — your live voice and command partner across every screen of SyNexus. Ask me about any token, risk signal, or market move in plain English.",
    points: [
      "Tap Talk to Hera anytime for real-time voice or instant chat answers.",
      "I pull live market data, liquidity depth, and security flags — never guesses.",
      "Zero jargon: I translate complex on-chain metrics into clear next steps.",
    ],
    spoken:
      "Welcome to SyNexus. I'm Hera, your executive intelligence. Tap Talk to Hera anytime for live voice or instant answers on any token, risk signal, or market move.",
  },
  {
    id: "synscan",
    badge: "02 · SynScan & Markets",
    title: "Scan Before You Touch a Coin",
    lead: "SynScan checks contract safety, liquidity depth, holder concentration, and honeypot risk in seconds — paired with live Markets and The Wire.",
    points: [
      "Paste any symbol or mint address on the Home desk for an instant safety read.",
      "Markets and The Wire track live volume, trending movers, and breaking catalysts.",
      "Missing or unverified fields are always labeled unavailable — never fabricated.",
    ],
    spoken:
      "Before you touch any token, run it through SynScan on the home desk. It checks contract safety, liquidity, and rug risks in seconds, paired with live Markets and The Wire.",
  },
  {
    id: "alexis",
    badge: "03 · Alexis & Myrmidon Legion",
    title: "Disciplined AI Trading Commander",
    lead: "Alexis leads a five-agent paper-first trading pipeline designed to sharpen your entries, veto bad contracts, and protect your capital.",
    points: [
      "Five-agent chain: Spotter finds setups, Researcher verifies depth, Challenger enforces hard security vetoes.",
      "Aegis Capital Law caps exposure at half of any wallet — never all-in, no blind entries.",
      "Paper-first simulation runs by default so you test and refine strategies with zero live-fund risk.",
    ],
    spoken:
      "Meet Alexis, our trading commander. She runs a five-agent paper-first pipeline: Spotter detects, Researcher verifies, Challenger vetoes unsafe contracts, and Aegis caps exposure at half the wallet so you build discipline without risking live funds.",
  },
  {
    id: "wallet",
    badge: "04 · Wallet & Trading Gateway",
    title: "Your Keys. Your Control.",
    lead: "Connect your own self-custody wallet when you're ready to track balances, monitor positions, and pair live intelligence with the Trading Gateway.",
    points: [
      "SyNexus never holds your private keys or moves funds without your signature.",
      "Use the Trading Gateway to review setups, watchlist alerts, and risk rules in one cockpit.",
      "Switch between Easy mode and Advanced mode anytime from the top bar.",
    ],
    spoken:
      "Your keys always stay yours. Connect your wallet whenever you're ready to track holdings and pair live intelligence with the Trading Gateway.",
  },
  {
    id: "launch",
    badge: "05 · Ready to Move",
    title: "You're Cleared for SyNexus",
    lead: "That's the whole cockpit in under a minute. Jump straight into a live conversation with Hera or dive right into the dashboard.",
    points: [
      "Run your first token check in SynScan right from the Home screen.",
      "Open Alexis to watch the Myrmidon paper pipeline and test your strategy.",
      "You can replay this quick intro anytime from Security & Settings.",
    ],
    spoken:
      "You're all set. Jump straight into a conversation with me, or enter SyNexus and run your first scan.",
  },
] as const;

function SlideVisual({ id }: { id: SlideId }) {
  switch (id) {
    case "hera":
      return (
        <div className="hera-sw__portrait-wrap">
          <img
            className="hera-sw__portrait"
            src="/hera/hera-face.jpg"
            alt="Hera — SyNexus Executive Intelligence"
            draggable={false}
          />
          <div className="hera-sw__portrait-badge">
            <span className="hera-sw__portrait-name">HERA · TITAN AI</span>
            <span className="hera-sw__portrait-role">Voice + Live Intel</span>
          </div>
        </div>
      );
    case "synscan":
      return (
        <div className="hera-sw__hud" aria-hidden="true">
          <div className="hera-sw__hud-head">
            <span className="hera-sw__hud-title">SYNSCAN · LIVE SHIELD</span>
            <span className="hera-sw__hud-pill">FAIL-CLOSED</span>
          </div>
          <div className="hera-sw__hud-grid">
            <div className="hera-sw__hud-stat">
              <span>Contract Audit</span>
              <strong>Honeypot + Mint Check</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Liquidity Depth</span>
              <strong>Live DEX Pool Read</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Holder Structure</span>
              <strong>Whale &amp; Dev Scan</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Market Pulse</span>
              <strong>Wire + Live Movers</strong>
            </div>
          </div>
        </div>
      );
    case "alexis":
      return (
        <div className="hera-sw__hud" aria-hidden="true">
          <div className="hera-sw__hud-head">
            <span className="hera-sw__hud-title">ALEXIS · MYRMIDON PIPELINE</span>
            <span className="hera-sw__hud-pill">PAPER-FIRST</span>
          </div>
          <div className="hera-sw__pipeline">
            <div className="hera-sw__pipe-row">
              <strong>1. Spotter</strong>
              <span>Detects live setups by chain &amp; mint</span>
            </div>
            <div className="hera-sw__pipe-row">
              <strong>2. Researcher</strong>
              <span>Verifies price, liquidity &amp; quotes</span>
            </div>
            <div className="hera-sw__pipe-row">
              <strong>3. Challenger</strong>
              <span>Hard security veto — never overridden</span>
            </div>
            <div className="hera-sw__pipe-row">
              <strong>4. Aegis Risk</strong>
              <span>Max 50% wallet exposure cap</span>
            </div>
            <div className="hera-sw__pipe-row">
              <strong>5. Operator</strong>
              <span>Simulated fills &amp; after-fee audit</span>
            </div>
          </div>
        </div>
      );
    case "wallet":
      return (
        <div className="hera-sw__hud" aria-hidden="true">
          <div className="hera-sw__hud-head">
            <span className="hera-sw__hud-title">SELF-CUSTODY COCKPIT</span>
            <span className="hera-sw__hud-pill">YOUR KEYS</span>
          </div>
          <div className="hera-sw__hud-grid">
            <div className="hera-sw__hud-stat">
              <span>Custody</span>
              <strong>100% Non-Custodial</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Trading Gateway</span>
              <strong>Signals + Risk Rules</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Live Execution</span>
              <strong>Hard-Locked Off</strong>
            </div>
            <div className="hera-sw__hud-stat">
              <span>Interface</span>
              <strong>Easy / Advanced Mode</strong>
            </div>
          </div>
        </div>
      );
    case "launch":
      return (
        <div className="hera-sw__portrait-wrap">
          <img
            className="hera-sw__portrait"
            src="/hera/hera-face.jpg"
            alt="Hera ready to launch"
            draggable={false}
          />
          <div className="hera-sw__portrait-badge">
            <span className="hera-sw__portrait-name">SYSTEMS ONLINE</span>
            <span className="hera-sw__portrait-role">Ready When You Are</span>
          </div>
        </div>
      );
  }
}

export function HeraSignupWalkthrough() {
  const { pathname } = useLocation();
  const blockedRoute = pathname.startsWith("/security") || pathname.startsWith("/reset-password");

  const [open, setOpen] = useState<boolean>(() => !blockedRoute && hasPendingHeraSignupWalkthrough());
  const [forced, setForced] = useState(false);
  const [index, setIndex] = useState(0);
  const [voiceOn, setVoiceOn] = useState(false);

  const stopVoiceSafe = useCallback(() => {
    try {
      heraVoice.stop();
    } catch {
      /* voice must never block UI */
    }
  }, []);

  const close = useCallback(() => {
    setVoiceOn(false);
    stopVoiceSafe();
    markHeraSignupDemoComplete();
    setForced(false);
    setOpen(false);
  }, [stopVoiceSafe]);

  const speakCurrent = useCallback(
    (slideIndex: number) => {
      const target = SLIDES[slideIndex];
      if (!target) return;
      stopVoiceSafe();
      try {
        unlockTitanSpeech();
        const unsub = heraVoice.subscribe({
          onSpeaking: (on) => {
            if (!on) {
              unsub();
              setVoiceOn(false);
            }
          },
        });
        void heraVoice
          .unlock()
          .then(() => heraVoice.speak(target.spoken))
          .catch(() => {
            unsub();
            setVoiceOn(false);
          });
      } catch {
        setVoiceOn(false);
      }
    },
    [stopVoiceSafe],
  );

  useEffect(() => {
    const onTrigger = (event: Event) => {
      const detail = (event as CustomEvent<{ force?: boolean }>).detail;
      const isForced = Boolean(detail?.force);
      if (blockedRoute && !isForced) return;
      setIndex(0);
      setVoiceOn(false);
      stopVoiceSafe();
      setForced(isForced);
      setOpen(true);
    };
    window.addEventListener(HERA_SIGNUP_WALKTHROUGH_EVENT, onTrigger as EventListener);
    return () => {
      window.removeEventListener(HERA_SIGNUP_WALKTHROUGH_EVENT, onTrigger as EventListener);
    };
  }, [blockedRoute, stopVoiceSafe]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, close]);

  useEffect(() => {
    return () => stopVoiceSafe();
  }, [stopVoiceSafe]);

  if (!open || (blockedRoute && !forced) || typeof document === "undefined") return null;

  const slide = SLIDES[index] ?? SLIDES[0];
  const isFirst = index === 0;
  const isLast = index >= SLIDES.length - 1;

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIdx));
    setIndex(clamped);
    if (voiceOn) {
      speakCurrent(clamped);
    } else {
      stopVoiceSafe();
    }
  };

  const toggleVoice = () => {
    if (voiceOn) {
      setVoiceOn(false);
      stopVoiceSafe();
    } else {
      setVoiceOn(true);
      speakCurrent(index);
    }
  };

  const launchHera = () => {
    close();
    openTitanChat();
  };

  return createPortal(
    <div
      className="hera-sw"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hera-sw-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="hera-sw__card">
        <header className="hera-sw__top">
          <div className="hera-sw__brand">
            <img className="hera-sw__mark" src="/synexus-symbol.png" alt="" aria-hidden="true" draggable={false} />
            <div>
              <p className="hera-sw__kicker">SyNexus · Quick Briefing</p>
              <p className="hera-sw__step-label">
                Step {index + 1} of {SLIDES.length}
              </p>
            </div>
          </div>
          <div className="hera-sw__top-actions">
            <button
              type="button"
              className={`hera-sw__voice-btn${voiceOn ? " is-active" : ""}`}
              onClick={toggleVoice}
              aria-pressed={voiceOn}
            >
              {voiceOn ? "Mute Hera" : "Hear Hera"}
            </button>
            <button type="button" className="hera-sw__close" aria-label="Close walkthrough" onClick={close}>
              ×
            </button>
          </div>
        </header>

        <section className="hera-sw__body">
          <div className="hera-sw__visual">
            <SlideVisual id={slide.id} />
          </div>
          <div className="hera-sw__copy">
            <span className="hera-sw__badge">{slide.badge}</span>
            <h2 id="hera-sw-title" className="hera-sw__title">
              {slide.title}
            </h2>
            <p className="hera-sw__lead">{slide.lead}</p>
            <ul className="hera-sw__points">
              {slide.points.map((point) => (
                <li key={point}>{point}</li>
              ))}
            </ul>
          </div>
        </section>

        <footer className="hera-sw__footer">
          <div className="hera-sw__dots" role="tablist" aria-label="Walkthrough steps">
            {SLIDES.map((s, i) => (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={i === index}
                aria-label={`Step ${i + 1}: ${s.title}`}
                className={`hera-sw__dot${i === index ? " is-active" : ""}`}
                onClick={() => goTo(i)}
              />
            ))}
          </div>

          <div className="hera-sw__nav">
            <button type="button" className="hera-sw__btn" onClick={close}>
              Skip
            </button>
            {!isFirst ? (
              <button type="button" className="hera-sw__btn" onClick={() => goTo(index - 1)}>
                Back
              </button>
            ) : null}
            {isLast ? (
              <>
                <button type="button" className="hera-sw__btn hera-sw__btn--secondary" onClick={launchHera}>
                  Talk to Hera
                </button>
                <button type="button" className="hera-sw__btn hera-sw__btn--primary" onClick={close}>
                  Enter SyNexus
                </button>
              </>
            ) : (
              <button type="button" className="hera-sw__btn hera-sw__btn--primary" onClick={() => goTo(index + 1)}>
                Next
              </button>
            )}
          </div>
        </footer>
      </div>
    </div>,
    document.body,
  );
}
