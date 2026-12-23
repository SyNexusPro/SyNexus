export const ORACLE_OPEN_LOGIN_EVENT = "synexus-oracle-open-login";
export const ORACLE_OPEN_CHAT_EVENT = "synexus-oracle-open-chat";
export const ORACLE_CLOSE_CHAT_EVENT = "synexus-oracle-close-chat";
export const TITAN_GATE_OPEN_FLAG = "synexus_open_titan_gate";

export function markTitanGateOpenIntent(): void {
  try {
    sessionStorage.setItem(TITAN_GATE_OPEN_FLAG, "1");
  } catch {
    /* private mode / quota */
  }
}

export function consumeTitanGateOpenIntent(): boolean {
  try {
    const shouldOpen = sessionStorage.getItem(TITAN_GATE_OPEN_FLAG) === "1";
    if (shouldOpen) sessionStorage.removeItem(TITAN_GATE_OPEN_FLAG);
    return shouldOpen;
  } catch {
    return false;
  }
}

export function hasTitanGateOpenIntent(): boolean {
  try {
    return sessionStorage.getItem(TITAN_GATE_OPEN_FLAG) === "1";
  } catch {
    return false;
  }
}

export function scrollTitanGateIntoView(): void {
  requestAnimationFrame(() => {
    document.getElementById("oracle-admin")?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}

/** Open the global Titan / Hera chat panel (TitanSheet). */
export function openTitanChat(): void {
  window.dispatchEvent(new Event(ORACLE_OPEN_CHAT_EVENT));
}

export function notifyTitanChatClosed(): void {
  window.dispatchEvent(new Event(ORACLE_CLOSE_CHAT_EVENT));
}

export function notifyTitanChatOpen(): void {
  window.dispatchEvent(new Event(ORACLE_OPEN_CHAT_EVENT));
}

/** Open the Titan gate on the current Pulse page (hash + event + scroll). */
export function openTitanGateInPlace(): void {
  window.location.hash = "#oracle-admin";
  window.dispatchEvent(new Event(ORACLE_OPEN_LOGIN_EVENT));
  scrollTitanGateIntoView();
}

/** Open the global quick-login sheet from anywhere in the app. */
export function openOracleLogin(): void {
  window.dispatchEvent(new Event(ORACLE_OPEN_LOGIN_EVENT));
}

let pendingRedirectLogin = false;

/** Arm a one-shot login sheet open across an AuthGuard redirect without polluting history.state. */
export function armPostRedirectLogin(): void {
  pendingRedirectLogin = true;
}

export function consumePostRedirectLogin(): boolean {
  if (!pendingRedirectLogin) return false;
  pendingRedirectLogin = false;
  return true;
}
