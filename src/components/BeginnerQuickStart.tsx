import { startHeraWalkthrough } from "../lib/heraWalkthrough";

/** Replaces the old three-step strip with one future-facing Hera tour CTA. */
export function BeginnerQuickStart() {
  return (
    <section className="hera-tour-cta" aria-label="Tour SyNexus with Hera">
      <div className="hera-tour-cta__copy">
        <p className="hera-tour-cta__eyebrow">Meet Hera</p>
        <h2 className="hera-tour-cta__title">Let her show you everything</h2>
        <p className="hera-tour-cta__body">
          A full walkthrough — charts, risk, wallets, markets, and what SyNexus can do for you. About ten minutes.
          Optional anytime.
        </p>
      </div>
      <button type="button" className="hera-tour-cta__btn" onClick={() => startHeraWalkthrough()}>
        Start Hera&apos;s tour
      </button>
    </section>
  );
}
