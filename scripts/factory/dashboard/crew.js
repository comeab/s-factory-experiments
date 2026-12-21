// The crew: a face for each agent and script on the line, and the mood the jobs put it in. Nothing
// here touches the page, so the factory's tests read it too.
import { ASKING, lastMove, stationOf } from "./line.js";

export const CREW = [
  { id: "intake", name: "Intake clerk", station: "intake" },
  { id: "planner", name: "Planner", station: "plan" },
  { id: "builder", name: "Builder", station: "build" },
  { id: "gate", name: "Gate", station: "gate" },
  { id: "code", name: "Code inspector", station: "review", reviewer: true },
  { id: "architecture", name: "Architecture inspector", station: "review", reviewer: true },
  { id: "security", name: "Security inspector", station: "review", reviewer: true },
  { id: "interface", name: "Interface inspector", station: "review", reviewer: true },
  { id: "verifier", name: "Verifier", station: "verify" },
  { id: "courier", name: "Courier", station: "hand-over" },
  { id: "tester", name: "Tester", station: "test" },
  { id: "analyst", name: "Analyst", station: "analysis" },
];

/** Moods, the most pressing first: a member shows the most pressing its jobs give it. */
export const MOODS = [
  "stuck",
  "puzzled",
  "stressed",
  "stern",
  "working",
  "waiting",
  "celebrating",
  "pleased",
  "idle",
];

export const MOOD_WORDS = {
  stuck: "stuck, needs you",
  puzzled: "has a question for you",
  stressed: "on the last round",
  stern: "asked for changes",
  working: "working",
  waiting: "waiting on people",
  celebrating: "celebrating",
  pleased: "satisfied",
  idle: "idle",
};

const CELEBRATE_MS = 6 * 60 * 60 * 1000;
/** The stations of a round: the last round there strains whoever works on it. */
const ROUND = ["build", "gate", "review", "verify"];
/** Where a member waits for a job that is not yet theirs. */
const WAITS_AT = { "handed-over": "hand-over", merged: "test" };

const member = (id) => CREW.find((one) => one.id === id);

/** The mood a job puts a member in, or null when the job is not theirs now. */
export function moodOf(job, id, now = Date.now()) {
  const { station: theirs, reviewer } = member(id);
  const station = WAITS_AT[job.stage] ?? stationOf(job);
  if (job.stage === "delivered") {
    return theirs === "analysis" && now - lastMove(job) < CELEBRATE_MS ? "celebrating" : null;
  }
  if (station !== theirs || job.stage === "dropped") return null;
  if (job.stage === "paused") {
    return reviewer && !(id in (job.rounds?.at(-1)?.reviews ?? {})) ? null : "waiting";
  }
  const lastRound = job.round > 1 && job.round >= job.roundLimit && ROUND.includes(station);
  if (reviewer) {
    const reviews = job.rounds?.at(-1)?.reviews ?? {};
    if (!(id in reviews)) return null;
    if (ASKING.includes(job.stage)) return job.stage === "needs-human" ? "stuck" : "puzzled";
    if (reviews[id] === "PASS") return "pleased";
    if (reviews[id]) return "stern";
    return lastRound ? "stressed" : "working";
  }
  if (job.stage === "needs-human") return "stuck";
  if (job.stage === "needs-info") return "puzzled";
  if (job.stage === "needs-design") return "waiting";
  if (WAITS_AT[job.stage]) return "waiting";
  return lastRound ? "stressed" : "working";
}

const pressing = (a, b) => MOODS.indexOf(a) - MOODS.indexOf(b);

/** Every member's mood, and the job that gives it, by the member's id. */
export function crewMoods(jobs, now = Date.now()) {
  return Object.fromEntries(
    CREW.map(({ id }) => {
      const moods = jobs
        .map((job) => ({ mood: moodOf(job, id, now), issue: job.issue }))
        .filter(({ mood }) => mood)
        .toSorted((a, b) => pressing(a.mood, b.mood));
      return [id, moods[0] ?? { mood: "idle", issue: null }];
    }),
  );
}

/** The member whose face a job's card shows, and in which mood; null when nobody has it. */
export function faceFor(job, now = Date.now()) {
  const faces = CREW.map(({ id }) => ({ id, mood: moodOf(job, id, now) }))
    .filter(({ mood }) => mood)
    .toSorted((a, b) => pressing(a.mood, b.mood));
  return faces[0] ?? null;
}
