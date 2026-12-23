import { useEffect, useState } from "react";
import { bindNativeAppLifecycle } from "../lib/nativePerformance";

/** False when app is backgrounded or tab is hidden — pause heavy polling and Hera live mic. */
export function useAppIsActive(): boolean {
  const [active, setActive] = useState(() =>
    typeof document !== "undefined" ? !document.hidden : true,
  );

  useEffect(() => {
    let disposed = false;
    let cleanup: (() => void) | undefined;

    const sync = (next: boolean) => {
      if (!disposed) setActive(next && (typeof document === "undefined" || !document.hidden));
    };

    const onVis = () => sync(typeof document === "undefined" || !document.hidden);
    const onPageHide = () => sync(false);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", onPageHide);

    void bindNativeAppLifecycle((next) => {
      sync(next);
    }).then((unsub) => {
      cleanup = unsub;
    });

    return () => {
      disposed = true;
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", onPageHide);
      cleanup?.();
    };
  }, []);

  return active;
}
