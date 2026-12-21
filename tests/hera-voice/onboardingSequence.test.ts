import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it, beforeEach } from "node:test";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

class MemoryStorage {
  private data = new Map<string, string>();
  getItem(key: string) {
    return this.data.has(key) ? this.data.get(key)! : null;
  }
  setItem(key: string, value: string) {
    this.data.set(key, String(value));
  }
  removeItem(key: string) {
    this.data.delete(key);
  }
  clear() {
    this.data.clear();
  }
}

const storage = new MemoryStorage();
const listeners = new Map<string, Set<EventListener>>();

function installDom() {
  const win = {
    addEventListener(type: string, listener: EventListener) {
      const set = listeners.get(type) ?? new Set();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: EventListener) {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent(event: Event) {
      for (const listener of listeners.get(event.type) ?? []) listener(event);
      return true;
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  Object.defineProperty(globalThis, "window", { value: win, configurable: true });
  Object.defineProperty(globalThis, "CustomEvent", {
    value: class CustomEvent<T> extends Event {
      detail: T;
      constructor(type: string, init?: { detail?: T }) {
        super(type);
        this.detail = init?.detail as T;
      }
    },
    configurable: true,
  });
}

installDom();

describe("Hera onboarding sequence", () => {
  beforeEach(() => {
    storage.clear();
    listeners.clear();
  });

  it("mounts only the new non-blocking HeraSignupWalkthrough on sign-up and never auto-mounts legacy tours", async () => {
    const demoSrc = read("src/lib/heraSignupDemo.ts");
    const shell = read("src/components/AppShell.tsx");
    const sw = read("src/components/HeraSignupWalkthrough.tsx");
    assert.match(demoSrc, /HERA_SIGNUP_WALKTHROUGH_EVENT/);
    assert.doesNotMatch(demoSrc, /queueHeraWalkthroughInvite\(\)/);
    assert.doesNotMatch(demoSrc, /HERA_AWAKENING_EVENT/);
    assert.match(shell, /<HeraSignupWalkthrough/);
    assert.doesNotMatch(shell, /<HeraWalkthrough/);
    assert.doesNotMatch(shell, /<OnboardingTour/);
    assert.doesNotMatch(shell, /<HeraAwakening/);
    assert.match(sw, /aria-label="Close walkthrough"/);
    assert.match(sw, /Alexis & Myrmidon Legion/);
    assert.match(sw, /SynScan & Markets/);
    const demo = await import("../../src/lib/heraSignupDemo.ts");
    demo.resetHeraSignupWalkthroughSessionForTests();
    const events: string[] = [];
    window.addEventListener("synexus-hera-signup-walkthrough", () => events.push("signup"));
    assert.equal(demo.queueHeraSignupDemo(), true);
    assert.deepEqual(events, ["signup"]);
    demo.markHeraSignupDemoComplete();
    assert.equal(demo.queueHeraSignupDemo(), false);
  });

  it("keeps walkthrough and academy overlays mutually exclusive in source", () => {
    const walk = read("src/components/HeraWalkthrough.tsx");
    const academy = read("src/components/hera/awakening/HeraAwakening.tsx");
    const css = read("src/index.css");
    assert.match(walk, /aria-label="Close"/);
    assert.match(walk, /Skip tour/);
    assert.match(walk, /Continue/);
    assert.match(academy, /isHeraWalkthroughOccupyingUi/);
    assert.match(academy, /queueHeraAwakeningAfterWalkthrough/);
    assert.match(academy, /aria-label="Close"/);
    assert.match(css, /\.hera-walk \{[\s\S]*z-index:\s*10080/);
    assert.match(css, /\.hera-walk-invite \{[\s\S]*z-index:\s*10070/);
  });

  it("starts academy only after the walkthrough invite and player leave the screen", async () => {
    const sequence = await import("../../src/lib/heraOnboardingSequence.ts");
    const walkthrough = await import("../../src/lib/heraWalkthrough.ts");
    walkthrough.resetHeraWalkthroughSessionFlagForTests();
    const started: string[] = [];
    window.addEventListener("synexus-hera-awakening", () => {
      started.push("academy");
    });

    walkthrough.queueHeraWalkthroughInvite();
    sequence.queueHeraAwakeningAfterWalkthrough();
    assert.equal(sequence.isHeraWalkthroughOccupyingUi(), true);
    assert.equal(sequence.startQueuedHeraAwakeningIfIdle(), false);
    assert.deepEqual(started, []);

    walkthrough.dismissHeraWalkthroughInvite();
    sequence.setHeraWalkthroughPlaying(true);
    assert.equal(sequence.startQueuedHeraAwakeningIfIdle(), false);

    sequence.setHeraWalkthroughPlaying(false);
    assert.equal(sequence.startQueuedHeraAwakeningIfIdle(), true);
    assert.deepEqual(started, ["academy"]);
    assert.equal(sequence.hasQueuedHeraAwakening(), false);
  });

  it("wires Full Tour, Not Now, Start with Hera, and X cleanly without blocking overlays", () => {
    const walk = read("src/components/HeraWalkthrough.tsx");
    const tour = read("src/components/OnboardingTour.tsx");
    const css = read("src/index.css");
    const decline = walk.match(/const declineInvite = \(\) => \{[\s\S]*?\n  \};/)?.[0] ?? "";
    assert.match(decline, /releaseHeraOnboardingOverlays\(\)/);
    assert.match(decline, /setMode\("hidden"\)/);
    assert.match(walk, /onClick=\{declineInvite\}>\s*Not Now/);
    assert.match(walk, /onClick=\{startWithHera\}>\s*Start with Hera/);
    assert.match(walk, /onClick=\{startFullTour\}>\s*Full Tour/);
    assert.match(walk, /aria-label="Close" onClick=\{declineInvite\}/);
    assert.match(walk, /openTitanChat\(\)/);
    assert.match(walk, /startInteractiveOnboardingTour\(\)/);
    assert.match(tour, /ONBOARDING_INTERACTIVE_START_EVENT/);
    assert.match(tour, /HERA_ONBOARDING_RELEASE_EVENT/);
    assert.match(tour, /MAX_FIND_ATTEMPTS/);
    assert.match(tour, /aria-label="Close" onClick=\{finish\}/);
    assert.match(css, /\.onboarding-tour__shade \{[\s\S]*?pointer-events:\s*none/);
    assert.match(css, /\.hera-walk-invite__btn \{[\s\S]*?pointer-events:\s*auto/);
    assert.match(css, /\.hera-walk-invite__actions \{[\s\S]*?pointer-events:\s*auto/);
  });

  it("releases every overlay if onboarding fails", async () => {
    const sequence = await import("../../src/lib/heraOnboardingSequence.ts");
    const walkthrough = await import("../../src/lib/heraWalkthrough.ts");
    walkthrough.resetHeraWalkthroughSessionFlagForTests();
    let released = false;
    window.addEventListener(sequence.HERA_ONBOARDING_RELEASE_EVENT, () => {
      released = true;
    });
    walkthrough.queueHeraWalkthroughInvite();
    sequence.queueHeraAwakeningAfterWalkthrough();
    sequence.setHeraWalkthroughPlaying(true);
    sequence.releaseHeraOnboardingOverlays();
    assert.equal(released, true);
    assert.equal(sequence.isHeraWalkthroughPlaying(), false);
    assert.equal(walkthrough.hasHeraWalkthroughInvite(), false);
    assert.equal(sequence.hasQueuedHeraAwakening(), false);
    assert.equal(walkthrough.hasHeraWalkthroughBeenShown(), true);
  });
});
