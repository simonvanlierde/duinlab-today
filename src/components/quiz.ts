// Quiz answers and finished days, kept in this browser only: the quiz island reads and writes them.
import { streak } from "../lib/day";
import type { Quiz } from "../lib/types";
import { lockedWrite } from "./locked";

export const KEY = "today.quiz.v1";

/** Saved picks belong to these questions; a rebuilt day can bring new ones. */
export const signature = (quiz: Quiz) => quiz.questions.map((q) => q.question).join("\n");

/**
 * The picks for `quiz` on `day`, the page's date (null where unanswered), and the days on which
 * every question was answered. Picks saved on another day or for other questions are dropped.
 * The day comes from the page, not the clock: a tab left open past midnight still shows that
 * day's quiz.
 */
export function loadQuiz(quiz: Quiz, day: string): { picks: (number | null)[]; done: string[] } {
  let picks: (number | null)[] = quiz.questions.map(() => null);
  let done: string[] = [];
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (Array.isArray(saved?.done)) done = saved.done.filter((d: unknown) => typeof d === "string");
    if (saved?.day === day && saved.sig === signature(quiz) && Array.isArray(saved.picks))
      picks = picks.map((_, i) =>
        Number.isInteger(saved.picks[i]) && saved.picks[i] >= 0 && saved.picks[i] < quiz.questions[i].answers.length
          ? saved.picks[i]
          : null,
      );
  } catch {
    // private window: the quiz still works for this visit
  }
  return { picks, done };
}

/** The saved picks over this tab's, where both answered, and the finished days of both. */
export const mergeSaved = (
  saved: { picks: (number | null)[]; done: string[] },
  picks: (number | null)[],
  done: string[],
) => ({
  picks: saved.picks.map((pick, i) => pick ?? picks[i] ?? null),
  done: [...new Set([...done, ...saved.done])],
});

/** Keeps the first saved answers across tabs; completing the quiz adds today to finished days. */
export async function saveQuiz(
  quiz: Quiz,
  picks: (number | null)[],
  done: string[],
  day: string,
): Promise<{ picks: (number | null)[]; done: string[] }> {
  const save = () => {
    const merged = mergeSaved(loadQuiz(quiz, day), picks, done);
    picks = merged.picks;
    const finished = merged.done;
    if (picks.every((p) => p !== null) && !finished.includes(day)) finished.push(day);
    try {
      localStorage.setItem(
        KEY,
        JSON.stringify({
          day,
          sig: signature(quiz),
          picks,
          done: finished,
        }),
      );
    } catch {
      // nothing to keep then
    }
    return { picks, done: finished };
  };
  return lockedWrite(KEY, save);
}

/** Consecutive days with the whole quiz answered, ending on `day` or the day before. */
export const quizStreak = (done: string[], day: string) => streak((d) => done.includes(d), day);
