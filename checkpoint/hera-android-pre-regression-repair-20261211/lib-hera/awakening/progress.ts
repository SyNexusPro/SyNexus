import { supabase } from "../../supabaseClient";
import { getCurrentUser } from "../../supabaseData";
import {
  HERA_AWAKENING_STORAGE_KEY,
  type AwakeningProgress,
} from "./types";
import { markLessonComplete, mergeAwakeningProgress } from "./progressLogic";

export { markLessonComplete, mergeAwakeningProgress };
export type { AwakeningProgress };

export type AwakeningProgressSource = "local" | "remote" | "merged" | "signed-out";

export type AwakeningProgressLoad = {
  progress: AwakeningProgress;
  source: AwakeningProgressSource;
  /** True when the hosted Academy table answered without error. */
  remoteAvailable: boolean;
};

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
      completedLessons: Array.isArray(parsed.completedLessons)
        ? parsed.completedLessons.filter((id) => typeof id === "string")
        : [],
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
  const loaded = await loadAwakeningProgressDetailed();
  return loaded.progress;
}

export async function loadAwakeningProgressDetailed(): Promise<AwakeningProgressLoad> {
  const local = readLocal();
  if (!supabase) {
    return { progress: local, source: "local", remoteAvailable: false };
  }
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { progress: local, source: "signed-out", remoteAvailable: false };
    }
    const { data, error } = await supabase
      .from("hera_academy_progress")
      .select("experience_level, completed_lessons, awakening_completed")
      .eq("user_id", user.id)
      .maybeSingle();
    if (error) {
      return { progress: local, source: "local", remoteAvailable: false };
    }
    if (!data) {
      if (local.completedLessons.length || local.awakeningCompleted) {
        await saveAwakeningProgress(local);
      }
      return { progress: local, source: "remote", remoteAvailable: true };
    }
    const remote: AwakeningProgress = {
      level:
        data.experience_level === "intermediate" || data.experience_level === "advanced"
          ? data.experience_level
          : "beginner",
      completedLessons: Array.isArray(data.completed_lessons) ? data.completed_lessons : [],
      awakeningCompleted: data.awakening_completed === true,
    };
    const merged = mergeAwakeningProgress(local, remote);
    writeLocal(merged);
    const changed =
      merged.completedLessons.length !== remote.completedLessons.length ||
      merged.awakeningCompleted !== remote.awakeningCompleted ||
      merged.level !== remote.level;
    if (changed) await saveAwakeningProgress(merged);
    return {
      progress: merged,
      source: changed ? "merged" : "remote",
      remoteAvailable: true,
    };
  } catch {
    return { progress: local, source: "local", remoteAvailable: false };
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
