import { supabase } from "../../supabaseClient";
import { getCurrentUser } from "../../supabaseData";
import {
  HERA_AWAKENING_STORAGE_KEY,
  type AwakeningProgress,
} from "./types";
import { markLessonComplete } from "./progressLogic";

export { markLessonComplete };
export type { AwakeningProgress };

const EMPTY: AwakeningProgress = {
  level: "beginner",
  completedLessons: [],
  awakeningCompleted: false,
};

function readLocal(): AwakeningProgress {
  try {
    const raw = localStorage.getItem(HERA_AWAKENING_STORAGE_KEY);
    if (!raw) return EMPTY;
    const parsed = JSON.parse(raw) as Partial<AwakeningProgress>;
    return {
      level: parsed.level === "intermediate" || parsed.level === "advanced" ? parsed.level : "beginner",
      completedLessons: Array.isArray(parsed.completedLessons) ? parsed.completedLessons.filter((id) => typeof id === "string") : [],
      awakeningCompleted: parsed.awakeningCompleted === true,
    };
  } catch {
    return EMPTY;
  }
}

function writeLocal(progress: AwakeningProgress): void {
  try {
    localStorage.setItem(HERA_AWAKENING_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    /* private mode */
  }
}

export function readAwakeningProgress(): AwakeningProgress {
  return readLocal();
}

export async function loadAwakeningProgress(): Promise<AwakeningProgress> {
  const local = readLocal();
  if (!supabase) return local;
  try {
    const user = await getCurrentUser();
    if (!user) return local;
    const { data, error } = await supabase
      .from("hera_academy_progress")
      .select("experience_level, completed_lessons, awakening_completed")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error || !data) return local;
    const remote: AwakeningProgress = {
      level: data.experience_level === "intermediate" || data.experience_level === "advanced" ? data.experience_level : "beginner",
      completedLessons: Array.isArray(data.completed_lessons) ? data.completed_lessons : [],
      awakeningCompleted: data.awakening_completed === true,
    };
    writeLocal(remote);
    return remote;
  } catch {
    return local;
  }
}

export async function saveAwakeningProgress(progress: AwakeningProgress): Promise<void> {
  writeLocal(progress);
  if (!supabase) return;
  try {
    const user = await getCurrentUser();
    if (!user) return;
    await supabase.from("hera_academy_progress").upsert({
      user_id: user.id,
      experience_level: progress.level,
      completed_lessons: progress.completedLessons,
      awakening_completed: progress.awakeningCompleted,
      updated_at: new Date().toISOString(),
    });
  } catch {
    /* local copy remains */
  }
}

