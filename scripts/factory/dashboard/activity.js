// What a running job's agents are doing: a line on its card, and on its page each agent's latest
// steps, with a warning when one looks stuck. The server reads them from the agents' transcripts.
import { el } from "./dom.js";

const DONE = {
  read: "Read",
  search: "Searched",
  run: "Ran",
  edit: "Edited",
  write: "Wrote",
  fetch: "Fetched",
  use: "Used",
  say: "Said",
};
const DOING = {
  read: "Reading",
  search: "Searching",
  run: "Running",
  edit: "Editing",
  write: "Writing",
  fetch: "Fetching",
  use: "Using",
};
// What is a path or a command, set as code; the rest is words.
const CODE = ["read", "search", "run", "edit", "write", "fetch"];

const CLOCK = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });

/** "security reviewer" for reviewer-security, else the agent's own name. */
export const agentName = (agent) =>
  agent.startsWith("reviewer-") ? `${agent.slice("reviewer-".length)} reviewer` : agent;

const verb = (step) => (step.running ? DOING[step.kind] : DONE[step.kind]) ?? step.kind;
const what = (step) => (CODE.includes(step.kind) ? el("code", {}, step.text) : `“${step.text}”`);

/** The agents still at work, the one that wrote last first. */
const working = (job) =>
  (job.activity ?? [])
    .filter((agent) => !agent.finished)
    .toSorted((a, b) => Date.parse(b.updated ?? 0) - Date.parse(a.updated ?? 0));

/** On a card: the latest step of the agent that wrote last, and a warning if any agent looks stuck. */
export function nowLine(job) {
  const [latest] = working(job);
  const step = latest?.steps.at(-1);
  const stuck = (job.activity ?? []).find((agent) => agent.signal);
  return [
    step
      ? el("p", { className: "now" }, `Now, the ${agentName(latest.agent)}: ${verb(step).toLowerCase()} `, what(step))
      : null,
    stuck
      ? el("p", { className: "stuck" }, `The ${agentName(stuck.agent)} looks stuck. `, el("a", { href: `#${job.issue}` }, "See what it does"))
      : null,
  ];
}

function stepItem(step) {
  return el(
    "li",
    { className: [step.running ? "running" : "", step.error ? "failed" : ""].join(" ").trim() },
    el("time", { dateTime: step.at ?? "" }, step.at ? CLOCK.format(new Date(step.at)) : ""),
    el("span", { className: "verb" }, verb(step)),
    el("span", { className: "what" }, what(step)),
    step.error ? el("span", { className: "error" }, `Failed: ${step.error}`) : null,
  );
}

function agentBlock(agent, duration) {
  const since = agent.started ? duration(Date.now() - Date.parse(agent.started)) : "";
  const state = agent.finished ? "finished" : `working${since ? `, ${since}` : ""}`;
  const earlier = agent.count - agent.steps.length;
  const body = [
    agent.signal ? el("p", { className: "stuck", role: "status" }, agent.signal.text) : null,
    earlier > 0 ? el("p", { className: "meta" }, `${earlier} earlier ${earlier === 1 ? "step" : "steps"} not shown.`) : null,
    el("ol", { className: "steps" }, agent.steps.map(stepItem)),
  ];
  const heading = [
    el("strong", {}, agentName(agent.agent)),
    ` · round ${agent.round} · ${state} · ${agent.count} ${agent.count === 1 ? "step" : "steps"}`,
  ];
  // A finished agent folds away; one at work stays open.
  if (agent.finished) {
    return el("details", { className: "agent" }, el("summary", {}, heading), body);
  }
  return el("section", { className: "agent" }, el("h4", {}, heading), body);
}

/** On a job's page: each agent of the stage it is in, and its latest steps. */
export function activityView(job, duration) {
  const agents = job.activity ?? [];
  if (agents.length === 0) return null;
  return el(
    "section",
    { className: "activity", ariaLabel: "What the agents are doing" },
    el("h3", {}, "What the agents are doing"),
    agents.map((agent) => agentBlock(agent, duration)),
  );
}
