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
    const stopMic = () => {
      heraLiveVoice.setMuted(true);
      heraLiveVoice.disconnect();
    };
    /** Off-screen: wake-word only. Never answer ambient talk while hidden. */
    const onHide = () => {
      if (document.hidden) stopMic();
    };
    const onPageHide = () => {
      stopMic();
    };
    const onSleep = () => {
      stopMic();
    };
    const onWake = (event: Event) => {
      if (!isOwnerScreen()) return;
      const detail = (event as CustomEvent<{ remainder?: string }>).detail;
      const remainder = detail?.remainder?.trim() ?? "";
      heraLiveVoice.setMuted(false);
      heraLiveVoice.startListening();
      if (!remainder) return;
      window.dispatchEvent(new CustomEvent("titan-desk-command", { detail: { text: remainder } }));
      if (isOwnerDeskShowCommand(remainder)) return;
      if (remainder.length >= 3) void heraLiveVoice.sendText(remainder);
    };

    const enterReady = async () => {
      setStatus("checking");
      const allowed = await verifyOwnerHera();
      if (!alive) return;
      if (!allowed.ok) {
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

    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("titan-hera-sleep", onSleep);
    window.addEventListener("titan-hera-wake", onWake as EventListener);
    window.addEventListener(OWNER_ACCESS_CHANGED, onOwnerAccess);
    const stopUpdateWatch = watchHeraSelfUpdate();

    if (document.hidden) stopMic();
    void enterReady();

    return () => {
      alive = false;
      stopMic();
      stopThreadWatch?.();
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("titan-hera-sleep", onSleep);
      window.removeEventListener("titan-hera-wake", onWake as EventListener);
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
        <GodModeLogin redirectTo="/owner/hera" />
      </div>,
      document.body,
    );
  }

  if (!ready) {
    return createPortal(
      <div className="hera-screen" role="dialog" aria-modal="true" aria-label="Hera">
        <div className="hera-screen__stage">
          <HeraHologramPortrait state="idle" isActive={false} emotion="neutral" audioLevel={0} viseme="sil" />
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
