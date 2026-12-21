import { useEffect, useState } from "react";
import { ACADEMY_TRACKS, AWAKENING_LESSONS } from "../lib/hera/awakening/registry";
import {
  loadAwakeningProgressDetailed,
  type AwakeningProgress,
  type AwakeningProgressLoad,
} from "../lib/hera/awakening/progress";
import { ACADEMY_SPECIALISTS } from "../lib/hera/awakening/specialists";
import { CRYPT_ACADEMY_NAME } from "../lib/hera/awakening/types";
import { HeraAwakening, startHeraAwakening } from "../components/hera/awakening/HeraAwakening";

function syncLabel(load: AwakeningProgressLoad | null): string {
  if (!load) return "Loading progress…";
  if (load.source === "signed-out") {
    return `Progress is saved on this device. Sign in after the ${CRYPT_ACADEMY_NAME} table is applied to sync across devices.`;
  }
  if (!load.remoteAvailable) {
    return `Progress is saved on this device. Hosted sync is unavailable until hera_academy_progress is applied in Supabase.`;
  }
  if (load.source === "merged") return "Progress merged from this device and your account.";
  return "Progress synced to your account.";
}

export function HeraAcademy() {
  const [load, setLoad] = useState<AwakeningProgressLoad | null>(null);
  const progress: AwakeningProgress = load?.progress ?? {
    level: "beginner",
    completedLessons: [],
    awakeningCompleted: false,
  };

  useEffect(() => {
    let cancelled = false;
    void loadAwakeningProgressDetailed().then((next) => {
      if (!cancelled) setLoad(next);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const academyLessons = AWAKENING_LESSONS.filter((lesson) => lesson.academy);
  const completedCount = academyLessons.filter((lesson) => progress.completedLessons.includes(lesson.id)).length;

  return (
    <div className="page hera-academy">
      <header className="hera-academy__hero">
        <p className="syn-brand-subtitle">{CRYPT_ACADEMY_NAME}</p>
        <h1>Learn crypto with Hera</h1>
        <p>
          Welcome to {CRYPT_ACADEMY_NAME}. Hera is the lead instructor. She breaks every crypto idea into everyday
          words — plain meaning, why it matters, and how SyNexus handles it. Markets, Security, Product, and Risk
          specialists prepare notes under her. Lessons use the live app. Simulations never move funds, and missing
          features stay labeled unavailable.
        </p>
        <p className="hera-academy__sync" role="status">
          {syncLabel(load)} · {completedCount}/{academyLessons.length} lessons · {progress.level}
        </p>
        <div className="hera-academy__actions">
          <button type="button" onClick={() => startHeraAwakening()}>
            Start guided path
          </button>
        </div>
      </header>

      <section className="hera-academy__specialists" aria-label="Specialists under Hera">
        <h2>Under Hera</h2>
        <ul>
          {ACADEMY_SPECIALISTS.map((specialist) => (
            <li key={specialist.id}>
              <strong>{specialist.label}</strong>
              <span>{specialist.prepares}</span>
            </li>
          ))}
        </ul>
      </section>

      {ACADEMY_TRACKS.map((track) => {
        const lessons = academyLessons.filter((lesson) => lesson.track === track.id);
        if (!lessons.length) return null;
        return (
          <section key={track.id} className="hera-academy__track">
            <header>
              <h2>{track.title}</h2>
              <p>{track.blurb}</p>
            </header>
            <ul className="hera-academy__list">
              {lessons.map((lesson) => {
                const done = progress.completedLessons.includes(lesson.id);
                const specialist = ACADEMY_SPECIALISTS.find((entry) => entry.id === lesson.specialist);
                return (
                  <li key={lesson.id}>
                    <button type="button" onClick={() => startHeraAwakening(lesson.id)}>
                      <strong>{lesson.title}</strong>
                      <small>
                        {done ? "Completed · " : ""}
                        {specialist ? `${specialist.label} under Hera · ` : ""}
                        {lesson.summary}
                      </small>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      <HeraAwakening />
    </div>
  );
}
