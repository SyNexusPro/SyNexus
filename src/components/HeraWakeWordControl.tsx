import { useTranslation } from "react-i18next";
import { useTitanChatOpen } from "../hooks/useTitanChatOpen";
import { useHeraWakeWordSetting } from "../hooks/useHeraWakeWordSetting";
import { openTitanChat } from "../lib/openOracleLogin";
import { unlockTitanSpeech } from "../lib/titanVoice";
import { dockHeraListenToSettings } from "../lib/hera/wakeWord";

/**
 * Bottom-nav Listen control. Turns wake-word listening on/off.
 * Does not open Hera unless the microphone is denied/unavailable (type fallback).
 */
export function HeraWakeWordControl() {
  const { t } = useTranslation();
  const heraOpen = useTitanChatOpen();
  const { enabled, permission, toggle } = useHeraWakeWordSetting();

  const denied = permission === "denied";
  const unsupported = permission === "unsupported";
  const listening = enabled && !denied && !unsupported && !heraOpen;

  function handleClick() {
    if (denied || unsupported) {
      openTitanChat();
      return;
    }
    unlockTitanSpeech();
    dockHeraListenToSettings();
    toggle();
  }

  const label = denied ? "Type" : unsupported ? "Hera" : t("nav.listen");
  const hint = denied
    ? "Microphone blocked — tap to type to Hera"
    : unsupported
      ? "Wake word unavailable — tap to type to Hera"
      : enabled
        ? "Listening for “Hera” or “Titan”. Tap to turn off."
        : "Tap to listen for “Hera” or “Titan”";

  return (
    <button
      type="button"
      className={`bottom-nav__link${listening || heraOpen ? " is-active" : ""}`}
      data-tour="nav-listen"
      onClick={handleClick}
      aria-pressed={enabled && !denied}
      aria-label={hint}
      title={hint}
    >
      <span className="bottom-nav__icon bottom-nav__icon--listen" aria-hidden>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="9" y="4" width="6" height="10" rx="3" />
          <path d="M6.5 11.5a5.5 5.5 0 0 0 11 0" />
          <path d="M12 17v3" />
        </svg>
      </span>
      {label}
    </button>
  );
}
