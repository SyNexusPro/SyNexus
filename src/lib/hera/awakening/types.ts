export type ExperienceLevel = "beginner" | "intermediate" | "advanced";

export type AwakeningProgress = {
  level: ExperienceLevel;
  completedLessons: string[];
  awakeningCompleted: boolean;
};

export type AwakeningStep = {
  id: string;
  title: string;
  /** Full spoken line for beginners. */
  speak: string;
  /** Shorter line for advanced learners. */
  speakAdvanced?: string;
  caption: string;
  /** In-app route. Omitted steps stay on the current screen. */
  route?: string;
  /** CSS selector for the real control to illuminate. */
  highlight?: string;
  /** Shown when the feature is not available in this build. */
  unavailable?: string;
  /** This step demonstrates a simulation and must say so. */
  simulation?: boolean;
};

export type AwakeningLesson = {
  id: string;
  title: string;
  summary: string;
  academy: boolean;
  steps: readonly AwakeningStep[];
};

export const HERA_AWAKENING_EVENT = "synexus-hera-awakening";
export const HERA_AWAKENING_STORAGE_KEY = "synexus_hera_awakening_v1";
