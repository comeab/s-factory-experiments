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
