import type { AwakeningProgress } from "./types";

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
