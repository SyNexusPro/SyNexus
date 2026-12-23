import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Navigate, useNavigate } from "react-router-dom";
import { GodModeLogin } from "../components/GodModeLogin";
import { isOwnerScreen } from "../lib/ownerScreen";
import { HeraHologramPortrait } from "../components/hera/HeraHologramPortrait";
import { HeraScreen } from "../components/hera/HeraScreen";
import { HeraOwnerCommandCenter } from "../components/hera/HeraOwnerCommandCenter";
import { DEFAULT_TITAN_BOT_NAME } from "../config/titanBot";
import { useTitanBotName } from "../hooks/useTitanBotName";
import { watchHeraSelfUpdate } from "../lib/hera/heraSelfUpdate";
import { isOwnerDeskShowCommand } from "../lib/hera/wakeWord";
import { heraLiveVoice } from "../services/heraVoice";
import {
  readDaysSinceLastVisit,
  resolveOperatorName,
  type OracleConversationContext,
} from "../lib/oracleSupremeConversation";
import { OWNER_ACCESS_CHANGED } from "../lib/ownerAccess";
import {
  enableOwnerHeraPush,
  pullOwnerHeraThread,
  requestHeraHomeShortcut,
  verifyOwnerHera,
  watchOwnerHeraThread,
} from "../lib/ownerHera";
import { resolveTitanBotName } from "../lib/titanBotName";
import { useOracleMarketFeed } from "../lib/useOracleMarketFeed";
import { useSolanaMoversBoard } from "../lib/useSolanaMoversBoard";
import { warmTitanBrain } from "../lib/titanConversation";

function isCompanionShell(): boolean {
  return typeof document !== "undefined" && document.documentElement.classList.contains("hera-companion");
}

type HeraNativeBridge = {
  hasDeviceBinding?: () => boolean;
  startWakeWord?: (phrase: string) => boolean;
  stopWakeWord?: () => void;
  wakeWordAvailable?: () => boolean;
  approvedVoiceId?: () => string;
};

function getHeraNative(): HeraNativeBridge | undefined {
  return (window as Window & { HeraNative?: HeraNativeBridge }).HeraNative;
}

function startCompanionWakeWord(): void {
  const native = getHeraNative();
  if (!native?.startWakeWord) return;
  try {
    native.startWakeWord("hera");
  } catch {
    /* native bridge unavailable */
  }
}

function stopCompanionWakeWord(): void {
  try {
    getHeraNative()?.stopWakeWord?.();
  } catch {
    /* ignore */
  }
}

function hasRestoredOwnerSession(): boolean {
  try {
    if (localStorage.getItem("synexus_owner_grant")) return true;
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) || "";
      if (key.includes("auth-token") || key.includes("supabase")) return true;
    }
  } catch {
    /* ignore */
  }
  return Boolean(getHeraNative()?.hasDeviceBinding?.());
}

/**
 * Owner-only full-screen Hera. The face, voice, and conversation are the existing ones.
 * The microphone starts after the server confirms the owner, and stops when this view closes.
 */
export function OwnerHera() {
  const navigate = useNavigate();
  const { name: titanBotName } = useTitanBotName();
  const [status, setStatus] = useState<"checking" | "ready" | "denied">("checking");
  const ready = status === "ready";
  const { tokens, feedSource } = useOracleMarketFeed({ enabled: ready, intervalMs: 20_000 });
  const { board: moversBoard } = useSolanaMoversBoard({ enabled: ready, intervalMs: 1_000 });

  useEffect(() => {
    let alive = true;
    let stopThreadWatch: (() => void) | null = null;
    let retryTimer = 0;
    const stopMic = () => {
      heraLiveVoice.setMuted(true);
      heraLiveVoice.disconnect();
    };
    /** Off-screen: wake-word only. Never answer ambient talk while hidden. */
    const onHide = () => {
      if (document.hidden) {
        stopMic();
        if (isCompanionShell()) startCompanionWakeWord();
        return;
      }
      if (isCompanionShell()) stopCompanionWakeWord();
      // Sync latest cross-device conversation turns when returning to foreground.
      void pullOwnerHeraThread();
    };
    const onPageHide = () => {
      stopMic();
      if (isCompanionShell()) startCompanionWakeWord();
    };
    const onSleep = () => {
      stopMic();
      if (isCompanionShell()) startCompanionWakeWord();
    };
    const onWake = (event: Event) => {
      if (!isOwnerScreen() && !isCompanionShell()) return;
      stopCompanionWakeWord();
      const detail = (event as CustomEvent<{ remainder?: string }>).detail;
      const remainder = detail?.remainder?.trim() ?? "";
      heraLiveVoice.setMuted(false);
      heraLiveVoice.startListening();
      if (!remainder) return;
      window.dispatchEvent(new CustomEvent("titan-desk-command", { detail: { text: remainder } }));
      if (isOwnerDeskShowCommand(remainder)) return;
      if (remainder.length >= 3) void heraLiveVoice.sendText(remainder);
    };

    const enterReady = async (attempt = 0) => {
      setStatus("checking");
      const allowed = await verifyOwnerHera();
      if (!alive) return;
      if (!allowed.ok) {
        // Companion: keep face up and silently retry when a vault/session exists.
        // Only show God-mode when the device has never been bound.
        // Bound devices retry silently. Fresh unbound installs surface God-mode after a short probe.
        if (isCompanionShell() && hasRestoredOwnerSession() && attempt < 8) {
          setStatus("checking");
          window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(() => {
            void enterReady(attempt + 1);
          }, 1200 + attempt * 800);
          return;
        }
        if (isCompanionShell() && !hasRestoredOwnerSession() && attempt < 2) {
          setStatus("checking");
          window.clearTimeout(retryTimer);
          retryTimer = window.setTimeout(() => {
            void enterReady(attempt + 1);
          }, 900);
          return;
        }
        setStatus("denied");
        return;
      }
      await pullOwnerHeraThread();
      if (!alive) return;
      stopThreadWatch?.();
      stopThreadWatch = watchOwnerHeraThread();
      setStatus("ready");
      warmTitanBrain();
      void enableOwnerHeraPush(allowed.vapidPublicKey);
      void requestHeraHomeShortcut();
    };

    const onOwnerAccess = () => {
      void enterReady();
    };

    const onLiveConnecting = () => {
      if (isCompanionShell()) stopCompanionWakeWord();
    };
    const onLiveIdle = () => {
      // Only resume wake when the companion is backgrounded (or intentionally sleeping).
      if (isCompanionShell() && (document.hidden || !isOwnerScreen())) {
        startCompanionWakeWord();
      }
    };

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("titan-hera-sleep", onSleep);
    window.addEventListener("titan-hera-wake", onWake as EventListener);
    window.addEventListener("hera-native-wake", onWake as EventListener);
    window.addEventListener("titan-hera-live-connecting", onLiveConnecting);
    window.addEventListener("titan-hera-live-idle", onLiveIdle);
    window.addEventListener(OWNER_ACCESS_CHANGED, onOwnerAccess);
    const stopUpdateWatch = watchHeraSelfUpdate();

    if (document.hidden) {
      stopMic();
      if (isCompanionShell()) startCompanionWakeWord();
    } else if (isCompanionShell()) {
      stopCompanionWakeWord();
    }
    // Give the Android vault a beat to restore localStorage before the first verify.
    const bootDelay = isCompanionShell() ? 120 : 0;
    const bootTimer = window.setTimeout(() => {
      void enterReady();
    }, bootDelay);

    return () => {
      alive = false;
      stopMic();
      stopCompanionWakeWord();
      stopThreadWatch?.();
      window.clearTimeout(retryTimer);
      window.clearTimeout(bootTimer);
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("titan-hera-sleep", onSleep);
      window.removeEventListener("titan-hera-wake", onWake as EventListener);
      window.removeEventListener("hera-native-wake", onWake as EventListener);
      window.removeEventListener("titan-hera-live-connecting", onLiveConnecting);
      window.removeEventListener("titan-hera-live-idle", onLiveIdle);
      window.removeEventListener(OWNER_ACCESS_CHANGED, onOwnerAccess);
      stopUpdateWatch();
    };
  }, []);
  const context = useMemo<OracleConversationContext>(
    () => ({
      operatorName: resolveOperatorName(null),
      titanBotName: titanBotName || resolveTitanBotName() || DEFAULT_TITAN_BOT_NAME,
      alertCount: 0,
      watchlistCount: 0,
      plan: "PRO",
      daysSinceLastVisit: readDaysSinceLastVisit(),
      tokens,
      feedSource,
      moversBoard,
    }),
    [feedSource, moversBoard, titanBotName, tokens],
  );

  if (status === "denied") {
    if (!isOwnerScreen()) return <Navigate to="/" replace />;
    return createPortal(
      <div className="hera-screen" role="dialog" aria-modal="true" aria-label="Hera">
        <div className="hera-screen__stage">
          <HeraHologramPortrait
            state="idle"
            isActive
            emotion="neutral"
            audioLevel={0}
            viseme="sil"
            reducedMotion={false}
            lowPerf={false}
          />
        </div>
        <GodModeLogin redirectTo="/owner/hera" />
      </div>,
      document.body,
    );
  }

  if (!ready) {
    return createPortal(
      <div className="hera-screen" role="dialog" aria-modal="true" aria-label="Hera">
        <div className="hera-screen__stage">
          <HeraHologramPortrait
            state="listening"
            isActive
            emotion="neutral"
            audioLevel={0.08}
            viseme="sil"
            reducedMotion={false}
            lowPerf={false}
          />
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <>
      <HeraScreen
        context={context}
        voiceActivation
        autoListen
        onClose={() => {
          heraLiveVoice.disconnect();
          navigate("/");
        }}
      />
      {createPortal(<HeraOwnerCommandCenter />, document.body)}
    </>
  );
}
