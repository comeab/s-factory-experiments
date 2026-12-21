// The lessons log of the main checkout, beside the jobs whose analyst proposed them: what waits for
// the developer, and their decision written in. knowledge.mjs has the format; the CLI and the
// dashboard both come here.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decideLesson, knowledge, lessonsOf, markLesson, parseLessons, pendingLessons } from "./knowledge.mjs";
import { Refused } from "./pipeline.mjs";
import { allJobs, readerOf, REPO } from "./state.mjs";

const file = () => join(REPO, knowledge().lessons);
const logText = () => (existsSync(file()) ? readFileSync(file(), "utf8") : "");

/** The jobs whose analyst wrote performance.md, with it. */
const analysed = () =>
  allJobs()
    .map((job) => ({ issue: job.issue, title: job.title, performance: readerOf(job)("performance.md") }))
    .filter((job) => job.performance);

/** What waits for the developer, and the log as it stands. */
export function pendingIn() {
  const text = logText();
  return { pending: pendingLessons(analysed(), text), entries: parseLessons(text) };
}

/**
 * Writes a decision into the log: for a job's lesson, `<issue>.<n>` with accept, same or reject; for a
 * logged one, `L-<n>` with applied or reject. Answers what to do next.
 */
export function decideIn(which, decision, why = null) {
  const text = logText();
  try {
    if (/^L-\d+$/.test(which ?? "")) {
      if (!["applied", "reject"].includes(decision)) throw new Error(`use: lesson ${which} applied | reject "<why>"`);
      writeFileSync(file(), markLesson(text, which, decision, why));
    } else {
      const [, issue, n] = /^#?(\d+)\.(\d+)$/.exec(which ?? "") ?? [];
      if (!issue) throw new Error('use: lesson <issue>.<n> accept | same | reject "<why>"');
      if (!["accept", "same", "reject"].includes(decision)) throw new Error(`use: lesson ${which} accept | same | reject "<why>"`);
      const job = analysed().find((one) => one.issue === Number(issue));
      const lesson = lessonsOf(job?.performance).find((one) => one.n === Number(n));
      if (!lesson) throw new Error(`#${issue} has no lesson ${n}`);
      writeFileSync(file(), decideLesson(text, { issue: Number(issue), lesson }, decision, why));
    }
  } catch (error) {
    throw error instanceof Refused ? error : new Refused(error.message);
  }
  return `${knowledge().lessons} is written: commit it, so that the analyst and the team read it.`;
}
