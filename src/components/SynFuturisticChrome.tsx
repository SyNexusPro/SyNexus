import {
  SYNEXUS_BRAND_NAME,
  SYNEXUS_PURPLE_X_SRC,
  SYNEXUS_WORDMARK_SRC,
  TITAN_AI_BRAND_NAME,
  TITAN_AI_BRAND_SLOGAN,
} from "../config/brand";
import { useSynexusUIMode } from "../hooks/useSynexusUIMode";
import "../pages/pricing.css";

export function SynFuturisticChrome() {
  const { mode, setMode } = useSynexusUIMode();

  return (
    <header className="syn-future-chrome" aria-label="SyNexus">
      <div className="syn-pricing__hero">
        <div className="syn-pricing__hera-wrap" aria-hidden="true">
          <img
            className="syn-pricing__hera-img"
            src="/hera/hera-face.jpg?v=holo-v2"
            alt=""
            draggable={false}
          />
          <div className="syn-pricing__hera-aura" />
        </div>

        <div className="syn-pricing__corner-x" aria-hidden="true">
          <img
            className="syn-pricing__corner-x-img"
            src={SYNEXUS_PURPLE_X_SRC}
            alt=""
            draggable={false}
          />
        </div>

        <div className="syn-pricing__brand">
          <p className="syn-pricing__titan-eyebrow">{TITAN_AI_BRAND_NAME.toUpperCase()}</p>
          <div className="syn-pricing__wordmark">
            <img
              className="syn-pricing__wordmark-img"
              src={SYNEXUS_WORDMARK_SRC}
              alt={SYNEXUS_BRAND_NAME}
              draggable={false}
            />
          </div>
          <p className="syn-pricing__tagline">{TITAN_AI_BRAND_SLOGAN}™</p>
          <div className="syn-pricing__beam" aria-hidden="true" />
        </div>

        <div className="syn-pricing__mode-row">
          <div className="syn-pricing__mode-pill" role="group" aria-label="Experience level">
            <button
              type="button"
              className={`syn-pricing__mode-btn${mode === "simple" ? " is-active" : ""}`}
              aria-pressed={mode === "simple"}
              onClick={() => setMode("simple")}
            >
              Easy
            </button>
            <button
              type="button"
              className={`syn-pricing__mode-btn${mode === "advanced" ? " is-active" : ""}`}
              aria-pressed={mode === "advanced"}
              onClick={() => setMode("advanced")}
            >
              Advanced
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
