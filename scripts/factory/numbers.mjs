// How a job went, in numbers: what each stage took, what each agent cost, and why each round began.
// Written to numbers.md at every move; the analyst reads it at the end.
import { WAITING } from "./pipeline.mjs";

const minutes = (ms) => Math.max(0, Math.round(ms / 60_000));
const thousands = (count) => (count / 1000).toFixed(count < 10_000 ? 1 : 0);

export function total(tokens) {
  const sum = (key) => tokens.reduce((all, one) => all + one[key], 0);
  return { written: sum("written"), read: sum("read"), cached: sum("cached") };
}

/** The job's numbers as Markdown. `now` ends the stage the job is in. */
export function numbers(job, now = new Date()) {
  const stages = job.history.map((entry, index) => ({
    ...entry,
    ms: Date.parse(job.history[index + 1]?.at ?? now) - Date.parse(entry.at),
  }));
  const waited = stages.filter(({ stage }) => WAITING.has(stage)).reduce((ms, s) => ms + s.ms, 0);
  const worked = stages.reduce((ms, s) => ms + s.ms, 0) - waited;
  const cost = (one) =>
    `${thousands(one.written)} | ${thousands(one.read)} | ${thousands(one.cached)}`;
  const tokens = job.tokens ?? [];
  return `${[
    `Working: ${minutes(worked)} min. Waiting for a person or the test environment: ${minutes(waited)} min. Rounds: ${job.round}.`,
    "## Stages",
    [
      "| Stage | Round | Minutes | Began because |",
      "| --- | --- | --- | --- |",
      ...stages.map((s) => `| ${s.stage} | ${s.round} | ${minutes(s.ms)} | ${s.why ?? ""} |`),
    ].join("\n"),
    "## Tokens",
    tokens.length === 0
      ? "Not counted: no transcript of this job's agents could be read."
      : [
          "In thousands. Cached is what an agent read again at each step, at a fraction of the price. The",
          "orchestrator's own session is not counted.\n",
          "| Agent | Round | Model | Written | Read | Cached |",
          "| --- | --- | --- | --- | --- | --- |",
          ...tokens.map((one) => `| ${one.agent} | ${one.round} | ${one.model} | ${cost(one)} |`),
          `| **All** | | | ${cost(total(tokens))} |`,
        ].join("\n"),
  ].join("\n\n")}\n`;
}

// ---- By stage, and over weeks ------------------------------------------------------------------

/** The stage each agent works in. The gate and the hand-over are scripts: they take time, no tokens. */
const STAGE_OF = {
  intake: "intake",
  planner: "plan",
  builder: "build",
  verifier: "verify",
  tester: "test",
  analyst: "analysis",
};
export const stageOfAgent = (agent) =>
  agent.startsWith("reviewer-") ? "review" : (STAGE_OF[agent] ?? null);

/** The stages a job works in, in the order of the line, for its numbers. */
export const WORKING = ["intake", "plan", "build", "gate", "review", "verify", "hand-over", "test", "analysis"];

/** What each working stage took: its minutes, all visits together, and the tokens its agents wrote. */
export function byStage(job, now = Date.now()) {
  const ms = {};
  job.history.forEach(({ stage, at }, index) => {
    const until = job.history[index + 1]?.at ?? new Date(now).toISOString();
    ms[stage] = (ms[stage] ?? 0) + Math.max(0, Date.parse(until) - Date.parse(at));
  });
  const tokens = {};
  for (const one of job.tokens ?? []) {
    const stage = stageOfAgent(one.agent);
    if (stage) tokens[stage] = (tokens[stage] ?? 0) + one.written;
  }
  return WORKING.filter((stage) => ms[stage] || tokens[stage]).map((stage) => ({
    stage,
    minutes: Math.round((ms[stage] ?? 0) / 60_000),
    tokens: tokens[stage] ?? 0,
  }));
}

const DAY_MS = 24 * 60 * 60 * 1000;
const median = (values) => {
  if (values.length === 0) return null;
  const sorted = values.toSorted((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};

/** The Monday, at midnight UTC, of the week `at` falls in. */
export function weekOf(at) {
  const day = new Date(Math.floor(Date.parse(at) / DAY_MS) * DAY_MS);
  return new Date(day.getTime() - ((day.getUTCDay() + 6) % 7) * DAY_MS).toISOString().slice(0, 10);
}

/** Working minutes, waits for a person or the test environment left out, until `stage` was first reached. */
function minutesTo(job, stage) {
  const end = job.history.findIndex((entry) => entry.stage === stage);
  if (end < 0) return null;
  let ms = 0;
  for (let index = 0; index < end; index += 1) {
    const { stage: at, at: from } = job.history[index];
    if (!WAITING.has(at)) ms += Date.parse(job.history[index + 1].at) - Date.parse(from);
  }
  return Math.round(ms / 60_000);
}

const ASKED = ["needs-info", "needs-human"];

/**
 * How the line went over the last `weeks` weeks, from the jobs that started in them. Each job is
 * { history, tokens, rounds }, with each round's { gate, reviews: { lens: verdict } }.
 *
 *   weeks      per week: jobs started, pull requests opened, delivered, tokens written, and the median
 *              working minutes to a pull request
 *   stages     where the tokens and the minutes went
 *   struggles  how often the gate failed, each review sent the work back, and a job needed the developer
 */
export function trends(jobs, now = Date.now(), weeks = 8) {
  const last = weekOf(new Date(now).toISOString());
  const starts = Array.from({ length: weeks }, (_, index) =>
    new Date(Date.parse(last) - (weeks - 1 - index) * 7 * DAY_MS).toISOString().slice(0, 10),
  );
  const inRange = jobs.filter((job) => job.history.length > 0 && weekOf(job.history[0].at) >= starts[0]);
  const enteredIn = (job, stage, week) =>
    job.history.some((entry) => entry.stage === stage && weekOf(entry.at) === week);
  const written = (job) => (job.tokens ?? []).reduce((sum, one) => sum + one.written, 0);

  const perWeek = starts.map((start) => {
    const started = inRange.filter((job) => weekOf(job.history[0].at) === start);
    const opened = inRange.filter((job) => enteredIn(job, "handed-over", start));
    return {
      start,
      started: started.length,
      pullRequests: opened.length,
      delivered: inRange.filter((job) => enteredIn(job, "delivered", start)).length,
      tokens: started.reduce((sum, job) => sum + written(job), 0),
      minutesToPullRequest: median(opened.map((job) => minutesTo(job, "handed-over"))),
    };
  });

  const stages = WORKING.map((stage) => {
    const rows = inRange.map((job) => byStage(job, now).find((one) => one.stage === stage)).filter(Boolean);
    return {
      stage,
      tokens: rows.reduce((sum, row) => sum + row.tokens, 0),
      minutes: median(rows.map((row) => row.minutes)),
    };
  }).filter(({ tokens, minutes }) => tokens > 0 || minutes);

  const rounds = inRange.flatMap((job) => job.rounds ?? []);
  const lenses = [...new Set(rounds.flatMap((round) => Object.keys(round.reviews ?? {})))].sort();
  const verdicts = (lens) => rounds.map((round) => round.reviews?.[lens]).filter(Boolean);
  const gates = rounds.map((round) => round.gate).filter(Boolean);
  const built = inRange.filter((job) => (job.rounds ?? []).length > 0);
  const opened = inRange.filter((job) => job.history.some(({ stage }) => stage === "handed-over"));
  return {
    overall: {
      pullRequests: perWeek.reduce((sum, week) => sum + week.pullRequests, 0),
      minutesToPullRequest: median(opened.map((job) => minutesTo(job, "handed-over"))),
      tokensPerJob: inRange.length > 0 ? Math.round(inRange.reduce((sum, job) => sum + written(job), 0) / inRange.length) : null,
    },
    weeks: perWeek,
    stages,
    struggles: {
      jobs: inRange.length,
      neededYou: inRange.filter((job) => job.history.some(({ stage }) => ASKED.includes(stage))).length,
      gate: { failed: gates.filter((verdict) => verdict === "FAIL").length, runs: gates.length },
      reviews: lenses.map((lens) => ({
        lens,
        changes: verdicts(lens).filter((verdict) => verdict !== "PASS").length,
        total: verdicts(lens).length,
      })),
      rounds: built.length > 0 ? built.reduce((sum, job) => sum + job.rounds.length, 0) / built.length : null,
    },
  };
}
