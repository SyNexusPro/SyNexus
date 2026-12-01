import { AWAKENING_LESSONS } from "../lib/hera/awakening/registry";
import { readAwakeningProgress } from "../lib/hera/awakening/progress";
import { startHeraAwakening } from "../components/hera/awakening/HeraAwakening";

export function HeraAcademy() {
  const progress = readAwakeningProgress();

  return (
    <div className="page hera-academy">
      <header>
        <p className="syn-brand-subtitle">Hera Academy</p>
        <h1>Learn SyNexus with Hera</h1>
        <p>
          Replay any lesson without starting over. Lessons use the live app. Simulations never move funds, and missing features stay labeled unavailable.
        </p>
      </header>
      <ul className="hera-academy__list">
        {AWAKENING_LESSONS.filter((lesson) => lesson.academy).map((lesson) => {
          const done = progress.completedLessons.includes(lesson.id);
          return (
            <li key={lesson.id}>
              <button type="button" onClick={() => startHeraAwakening(lesson.id)}>
                <strong>{lesson.title}</strong>
                <small>{done ? "Completed · " : ""}{lesson.summary}</small>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
