import { Component, type ErrorInfo, type ReactNode } from "react";
import { releaseHeraOnboardingOverlays } from "../lib/heraOnboardingSequence";

type Props = {
  children: ReactNode;
};

type State = {
  failed: boolean;
};

/** If walkthrough or academy throws, drop overlays and let the customer into SyNexus. */
export class HeraOnboardingBoundary extends Component<Props, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("Hera onboarding overlay failed", error, info);
    try {
      releaseHeraOnboardingOverlays();
    } catch {
      /* ignore */
    }
  }

  render() {
    if (this.state.failed) return null;
    return this.props.children;
  }
}
