import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation } from "react-router-dom";
import {
  consumePostRedirectLogin,
  ORACLE_CLOSE_CHAT_EVENT,
  ORACLE_OPEN_CHAT_EVENT,
  ORACLE_OPEN_LOGIN_EVENT,
} from "../lib/openOracleLogin";
import { archiveActiveConversationAndReset } from "../lib/titanChatLibrary";

export type TitanSheetMode = "chat" | "login";

type TitanShellContextValue = {
  sheetOpen: boolean;
  sheetMode: TitanSheetMode;
  openChat: () => void;
  openLogin: () => void;
  closeSheet: () => void;
};

function endActiveChatSession() {
  try {
    archiveActiveConversationAndReset();
  } catch {
    /* still close the sheet */
  }
}

const TitanShellContext = createContext<TitanShellContextValue | null>(null);

export function TitanShellProvider({ children }: { children: ReactNode }) {
  const location = useLocation();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [sheetMode, setSheetMode] = useState<TitanSheetMode>("chat");
  const sheetOpenRef = useRef(sheetOpen);
  const sheetModeRef = useRef(sheetMode);
  sheetOpenRef.current = sheetOpen;
  sheetModeRef.current = sheetMode;

  const openChat = useCallback(() => {
    setSheetMode("chat");
    setSheetOpen(true);
  }, []);

  const openLogin = useCallback(() => {
    setSheetMode("login");
    setSheetOpen(true);
  }, []);

  const closeSheet = useCallback(() => {
    if (sheetOpenRef.current && sheetModeRef.current === "chat") {
      endActiveChatSession();
    }
    setSheetOpen(false);
    window.dispatchEvent(new Event(ORACLE_CLOSE_CHAT_EVENT));
  }, []);

  useEffect(() => {
    function onOpenChat() {
      setSheetMode("chat");
      setSheetOpen(true);
    }
    function onOpenLogin() {
      setSheetMode("login");
      setSheetOpen(true);
    }
    window.addEventListener(ORACLE_OPEN_CHAT_EVENT, onOpenChat);
    window.addEventListener(ORACLE_OPEN_LOGIN_EVENT, onOpenLogin);
    return () => {
      window.removeEventListener(ORACLE_OPEN_CHAT_EVENT, onOpenChat);
      window.removeEventListener(ORACLE_OPEN_LOGIN_EVENT, onOpenLogin);
    };
  }, []);

  useEffect(() => {
    if (consumePostRedirectLogin()) {
      if (sheetOpenRef.current && sheetModeRef.current === "chat") {
        endActiveChatSession();
      }
      setSheetMode("login");
      setSheetOpen(true);
      return;
    }
    if (sheetOpenRef.current && sheetModeRef.current === "chat") {
      endActiveChatSession();
    }
    setSheetOpen(false);
  }, [location.pathname]);

  const value = useMemo(
    () => ({ sheetOpen, sheetMode, openChat, openLogin, closeSheet }),
    [sheetOpen, sheetMode, openChat, openLogin, closeSheet],
  );

  return <TitanShellContext.Provider value={value}>{children}</TitanShellContext.Provider>;
}

export function useTitanShell(): TitanShellContextValue {
  const ctx = useContext(TitanShellContext);
  if (!ctx) {
    throw new Error("useTitanShell must be used within TitanShellProvider");
  }
  return ctx;
}
