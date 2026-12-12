/** Member-facing Academy brand. Hera remains the lead instructor. */
export const CRYPT_ACADEMY_NAME = "CrYpt Academy";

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

export type AcademyTrack = "foundation" | "tools" | "safety" | "trading";

export type AwakeningLesson = {
  id: string;
  title: string;
  summary: string;
  academy: boolean;
  /** Curriculum group on the Academy page. */
  track: AcademyTrack;
  /** Educational specialist under Hera that prepares this lesson. */
  specialist: "markets" | "security" | "product" | "risk";
  steps: readonly AwakeningStep[];
};

export const HERA_AWAKENING_EVENT = "synexus-hera-awakening";
export const HERA_AWAKENING_STORAGE_KEY = "synexus_hera_awakening_v1";
