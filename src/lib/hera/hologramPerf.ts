/** Perf helpers for Hera hologram — keep mobile / low-end devices light. */

function isHeraCompanionShell(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.classList.contains("hera-companion");
}

export function prefersReducedMotion(): boolean {
  // Standalone Hera must keep blinks / lids / speech motion. Android accessibility
  // "remove animations" must not freeze her face in the companion shell.
  if (isHeraCompanionShell()) return false;
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function detectHeraLowPerf(): boolean {
  if (typeof window === "undefined") return true;
  // Companion still gets a lighter particle budget, but never drops lids/blinks.
  if (isHeraCompanionShell()) {
    const nav = navigator as Navigator & { deviceMemory?: number };
    const memory = nav.deviceMemory ?? 4;
    const cores = navigator.hardwareConcurrency ?? 4;
    return memory <= 2 || cores <= 2;
  }
  const nav = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  const cores = nav.hardwareConcurrency ?? 4;
  const memory = nav.deviceMemory ?? 4;
  const saveData = Boolean(nav.connection?.saveData);
  const slowNet = /2g|slow-2g/i.test(nav.connection?.effectiveType ?? "");
  const narrow = window.matchMedia("(max-width: 720px)").matches;
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return saveData || slowNet || memory <= 2 || cores <= 2 || (narrow && coarse);
}

export function hologramParticleBudget(lowPerf: boolean, reducedMotion: boolean): number {
  if (reducedMotion) return 8;
  if (lowPerf) return 18;
  return 42;
}
