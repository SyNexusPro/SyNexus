import type { AwakeningProgress, ExperienceLevel } from "./types";

const LEVEL_RANK: Record<ExperienceLevel, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
};

export function markLessonComplete(progress: AwakeningProgress, lessonId: string): AwakeningProgress {
  const completedLessons = progress.completedLessons.includes(lessonId)
    ? progress.completedLessons
    : [...progress.completedLessons, lessonId];
  return {
    ...progress,
    completedLessons,
    awakeningCompleted: lessonId === "awakening" ? true : progress.awakeningCompleted,
  };
}

/** Union local browser progress with a signed-in remote row. Never drops completed lessons. */
export function mergeAwakeningProgress(local: AwakeningProgress, remote: AwakeningProgress): AwakeningProgress {
  const completedLessons = Array.from(new Set([...local.completedLessons, ...remote.completedLessons]));
  const level =
    LEVEL_RANK[remote.level] >= LEVEL_RANK[local.level] ? remote.level : local.level;
  return {
    level,
    completedLessons,
    awakeningCompleted: local.awakeningCompleted || remote.awakeningCompleted || completedLessons.includes("awakening"),
  };
}
