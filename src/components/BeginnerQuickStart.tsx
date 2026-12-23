import { startHeraSignupWalkthrough } from "../lib/heraSignupDemo";

/** Replaces the old three-step strip with one future-facing Hera tour CTA. */
export function BeginnerQuickStart() {
  return (
    <section className="hera-tour-cta" aria-label="Tour SyNexus with Hera">
      <div className="hera-tour-cta__copy">
        <p className="hera-tour-cta__eyebrow">Meet Hera</p>
        <h2 className="hera-tour-cta__title">Let her show you everything</h2>
        <p className="hera-tour-cta__body">
          A quick 60-second briefing — Hera, SynScan, Alexis trading commander, Markets, and self-custody wallets.
          Optional anytime.
        </p>
      </div>
      <button type="button" className="hera-tour-cta__btn" onClick={() => startHeraSignupWalkthrough()}>
        Start Hera&apos;s tour
      </button>
    </section>
  );
}
