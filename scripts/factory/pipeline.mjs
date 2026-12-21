// The factory's rules, without any input or output: which stage follows which, who reviews what, and
// what the orchestrator does at each stage. job.mjs reads and writes the files around it.
// The flow is described in docs/factory/README.md.
import { branchProblems, titleProblems } from "./conventions.mjs";
import { designProblem } from "./design.mjs";

export const CONCURRENCY = 2;
export const MAX_ROUNDS = 3;

/**
 * Stages in which a job waits for a person's words, and takes them. In needs-design the planned
 * design waits for the developer to approve it, or to say what to change.
 */
export const ASKING = new Set(["needs-info", "needs-design", "needs-human", "handed-over"]);
/**
 * Those, the one that waits for the test environment, and a job the developer paused. A job that
 * waits holds no slot.
 */
export const WAITING = new Set([...ASKING, "merged", "paused"]);
export const FINISHED = new Set(["delivered", "dropped"]);

const RISKS = ["low", "medium", "high"];
const DESIGNS = ["review", "none"];
const SURFACES = ["interface", "security"];

/** A move the pipeline does not allow. The message says what is missing. */
export class Refused extends Error {}

function require(condition, message) {
  if (!condition) throw new Refused(message);
}

/** The `KEY: value` lines an agent's file opens with, up to the first blank line. */
export function header(text) {
  const fields = {};
  for (const line of text.split(/\r?\n/)) {
    const match = /^([A-Z]+): *(.+?) *$/.exec(line);
    if (!match) break;
    fields[match[1]] = match[2];
  }
  return fields;
}

/** The body of a `## heading` section, or null. */
export function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.indexOf(`## ${heading}`);
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim() || null;
}

/** The reviewers a change needs, with the model each one runs on. */
export function reviewersFor(risk, surfaces) {
  const reviewers = { architecture: "opus", code: risk === "low" ? "sonnet" : "opus" };
  if (surfaces.includes("security")) reviewers.security = "opus";
  if (surfaces.includes("interface")) reviewers.interface = "sonnet";
  return reviewers;
}

/** The pull request the builder wrote: its title on the first line, then its body. */
export function parsePullRequest(text, issue) {
  const [title, ...rest] = text.split(/\r?\n/);
  const body = rest.join("\n").trim();
  const { errors } = titleProblems(title);
  require(errors.length === 0, `pr.md title "${title}": ${errors.join(" ")}`);
  require(new RegExp(`^Closes #${issue}$`, "m").test(
    body,
  ), `pr.md must have the line "Closes #${issue}"`);
  return { title, body };
}

const BUG_HEADINGS = [
  "Observed behaviour",
  "Expected behaviour",
  "Safe reproduction",
  "Affected component",
];

/** A bug the tester wrote: its title on the first line, then the body the defect form would give. */
export function parseBug(text, file) {
  require(text, `${file} does not exist yet`);
  const [title, ...rest] = text.split(/\r?\n/);
  const body = rest.join("\n").trim();
  require(/^\[Bug\]: \S/.test(title), `${file} must open with "[Bug]: <title>", not "${title}"`);
  const missing = BUG_HEADINGS.filter((heading) => !body.split("\n").includes(`### ${heading}`));
  require(missing.length === 0, `${file} has no "### ${missing.join('", "### ')}"`);
  return { title, body };
}

function verdict(read, file, key, allowed) {
  const text = read(file);
  require(text !== null, `${file} does not exist yet`);
  const value = header(text)[key];
  require(allowed.includes(
    value,
  ), `${file} must open with "${key}: ${allowed.join(" | ")}", not "${text.split("\n", 1)[0]}"`);
  return value;
}

/** `SURFACES: none`, or a list, as the surfaces it names. */
function surfacesIn(text, file) {
  const { SURFACES: listed = "none" } = header(text);
  const surfaces = listed === "none" ? [] : listed.split(/, */);
  require(surfaces.every((surface) =>
    SURFACES.includes(surface),
  ), `${file}: SURFACES must be none, or any of ${SURFACES.join(", ")}`);
  return surfaces;
}

/**
 * The reviewers once there is code: those of the surfaces intake expected and of those the gate found
 * in the changed files. Intake's stay, as it knows what the issue means and the gate only where files are.
 */
function reviewersOfCode(job, checks) {
  const found = surfacesIn(checks, "checks.md");
  const surfaces = SURFACES.filter((s) => job.surfaces.includes(s) || found.includes(s));
  const reviewers = reviewersFor(job.risk, surfaces);
  const added = Object.keys(reviewers).filter((name) => !(name in job.reviewers));
  const why = ["the gate passed", ...added.map((name) => `the files need the ${name} review`)];
  return { why: why.join("; "), surfaces, reviewers };
}

/**
 * Whether the developer sees the planned design before anything is built, and why: intake judged the
 * change structural, the issue has the label that asks for it, or the project wants it at this risk.
 * `job.designAsked` and `job.designRisks` are set when the job is created.
 */
function designOf(said, job, risk) {
  const why = [
    said === "review" && "intake found the change structural",
    job.designAsked && "the issue asks for it",
    job.designRisks?.includes(risk) && `the project reviews the design of every ${risk} risk change`,
  ].filter(Boolean);
  return { design: why.length > 0 ? "review" : "none", designWhy: why.join("; ") || null };
}

function intakeFields(text, issue, job) {
  const { RISK: risk, BRANCH: branch = "", DESIGN: design } = header(text);
  require(RISKS.includes(risk), `intake.md: RISK must be one of ${RISKS.join(", ")}`);
  require(DESIGNS.includes(design), `intake.md: DESIGN must be one of ${DESIGNS.join(", ")}`);
  require(header(text).SURFACES, "intake.md: SURFACES is missing");
  const surfaces = surfacesIn(text, "intake.md");
  const { errors, warnings } = branchProblems(branch);
  require(errors.length + warnings.length === 0 &&
    branch
      .split("/")[1]
      ?.startsWith(
        `${issue}-`,
      ), `intake.md: BRANCH must be <type>/${issue}-<slug>. ${errors.join(" ")}`);
  return { risk, surfaces, branch, reviewers: reviewersFor(risk, surfaces), ...designOf(design, job, risk) };
}

/**
 * An issue goes stale while other work merges. Intake says whether its text still holds, and only the
 * developer lets a corrected one replace it: `approved` is their answer to a text intake proposed.
 */
function requireText(job, read, ready) {
  const text = header(read("intake.md")).TEXT;
  const allowed = ready ? ["current", "approved"] : ["current", "outdated"];
  require(allowed.includes(
    text,
  ), `intake.md: an issue that is ${ready ? "" : "not "}ready has "TEXT: ${allowed.join(" | ")}", not "${text}"`);
  if (text === "current") return;
  require(read("issue-new.md"), `issue-new.md does not exist, and intake.md says TEXT: ${text}`);
  require(text === "outdated" ||
    job.history.some(
      (entry) => entry.stage === "needs-info",
    ), "nobody was asked to approve issue-new.md");
}

/** A bug is built from a reproduction. Only the developer can say to go on without one. */
function requireReproduced(read) {
  const answer = header(read("intake.md")).REPRODUCED;
  require(["yes", "waived"].includes(
    answer,
  ), `intake.md: a bug is READY with "REPRODUCED: yes", or "waived" by the developer, not "${answer}"`);
  require(answer === "waived" ||
    read(
      "reproduction.patch",
    ), "reproduction.patch does not exist, and intake.md says REPRODUCED: yes");
}

/** Why a job comes back from a build that changed only the pull request's text. */
const TEXT_ONLY = "only the pull request's text changed";

/**
 * A round that only corrects `pr.md`, asked by `TEXT` from reviewers or the verifier. No code changes,
 * so it needs no room under the limit; a text still untrue after one such round goes to the developer.
 */
function textRound(job, file) {
  if (job.why === TEXT_ONLY) {
    return {
      stage: "needs-human",
      why: `pr.md is still not true after a round on its text: ${file}`,
    };
  }
  const next = job.round + 1;
  return {
    stage: "build",
    round: next,
    roundLimit: Math.max(job.roundLimit, next),
    why: `pr.md is not true yet: ${file}`,
  };
}

function anotherRound(job, why) {
  return job.round < job.roundLimit
    ? { stage: "build", round: job.round + 1, why }
    : { stage: "needs-human", why: `${why}, in the last of ${job.roundLimit} rounds` };
}

/** A `TEXT` answer lists the sentences of `pr.md` to correct, for the builder. */
const requireTextFixes = (read, file) =>
  require(section(read(file), "Fix in pr.md"), `${file} says TEXT, and has no ## Fix in pr.md`);

/**
 * What follows the job's current stage, as the fields of the job that change.
 *
 * `read(file)` returns a file of the job's folder, or null. `tree` is the worktree's state:
 * { head, clean, commits }.
 */
export function decide(job, read, tree) {
  const round = `round-${job.round}`;

  switch (job.stage) {
    case "intake": {
      const answer = verdict(read, "intake.md", "INTAKE", ["READY", "NOT-READY"]);
      require(tree.clean, "the worktree has uncommitted changes");
      requireText(job, read, answer === "READY");
      if (answer === "READY") {
        if (job.bug) requireReproduced(read);
        return { stage: "plan", why: "ready", ...intakeFields(read("intake.md"), job.issue, job) };
      }
      require(section(read("intake.md"), "Questions"), "intake.md has no ## Questions to ask");
      return { stage: "needs-info", why: "intake has questions" };
    }

    case "plan": {
      if (verdict(read, "plan.md", "PLAN", ["READY", "BLOCKED"]) === "BLOCKED") {
        return { stage: "needs-human", why: "the plan is blocked: plan.md" };
      }
      require(section(read("plan.md"), "Tasks"), "plan.md has no ## Tasks for the builder");
      const problem = designProblem(read("plan.md"));
      require(!problem, problem);
      // A decision record is a person's to accept: the plan that drafts one waits with its design.
      if (read("adr.md") !== null && !job.designApproved) {
        return {
          stage: "needs-design",
          why: "the planned design, and the decision it records, wait for you: plan.md, adr.md",
          design: "review",
          designWhy: job.design === "review" ? job.designWhy : "the plan records an architecture decision",
        };
      }
      if (job.design === "review" && !job.designApproved) {
        return { stage: "needs-design", why: "the planned design waits for you: plan.md" };
      }
      return { stage: "build", round: 1, why: "planned" };
    }

    case "build": {
      if (verdict(read, `${round}/build.md`, "BUILD", ["READY", "BLOCKED"]) === "BLOCKED") {
        return { stage: "needs-human", why: `the builder is blocked: ${round}/build.md` };
      }
      require(tree.clean, "the worktree has uncommitted changes");
      require(tree.commits > 0, "the branch has no commit of its own");
      require(read("pr.md") !== null, "pr.md does not exist yet");
      parsePullRequest(read("pr.md"), job.issue);
      // The commit the gate passed is still the branch's: it goes back to whoever sent it here.
      const { GATE: gate, COMMIT: gated } = lastGate(read, job);
      if (gate === "PASS" && gated === tree.head) {
        const verified = read(`round-${job.round - 1}/handover.md`) !== null;
        return { stage: verified ? "verify" : "review", why: TEXT_ONLY };
      }
      return { stage: "gate", why: "built" };
    }

    case "gate": {
      const passed = verdict(read, `${round}/checks.md`, "GATE", ["PASS", "FAIL"]) === "PASS";
      requireGated(read, job, tree);
      return passed
        ? { stage: "review", ...reviewersOfCode(job, read(`${round}/checks.md`)) }
        : anotherRound(job, `the gate failed: ${round}/checks.md`);
    }

    case "review": {
      const answers = Object.keys(job.reviewers).map((name) => {
        const file = `${round}/review-${name}.md`;
        const answer = verdict(read, file, "VERDICT", ["PASS", "TEXT", "CHANGES"]);
        if (answer === "TEXT") requireTextFixes(read, file);
        return [name, answer];
      });
      requireGated(read, job, tree);
      const asking = (word) =>
        answers.filter(([, answer]) => answer === word).map(([name]) => name);
      if (asking("CHANGES").length > 0) {
        return anotherRound(job, `changes asked by: ${asking("CHANGES").join(", ")}`);
      }
      if (asking("TEXT").length > 0) {
        return textRound(
          job,
          asking("TEXT")
            .map((name) => `${round}/review-${name}.md`)
            .join(", "),
        );
      }
      return { stage: "verify", why: "every review passed" };
    }

    case "verify": {
      const file = `${round}/handover.md`;
      const answer = verdict(read, file, "HANDOVER", ["READY", "TEXT", "ESCALATE"]);
      requireGated(read, job, tree);
      if (answer === "READY") return { stage: "hand-over", why: "every criterion is verified" };
      if (answer === "TEXT") {
        requireTextFixes(read, file);
        return textRound(job, file);
      }
      return { stage: "needs-human", why: `the verifier escalated: ${file}` };
    }

    case "test": {
      const answer = verdict(read, "test.md", "TEST", ["PASS", "BUGS", "BLOCKED"]);
      if (answer === "BLOCKED") {
        require(section(
          read("test.md"),
          "For the developer",
        ), 'test.md has no "## For the developer"');
        return { stage: "needs-human", why: "the test needs you: test.md" };
      }
      const analysed = (why, more) => ({ stage: "analysis", why, outcome: why, ...more });
      if (answer === "PASS") return analysed("tested, and every criterion holds");
      const { COUNT: count, CAUSED: listed } = header(read("test.md"));
      require(/^[1-9]\d*$/.test(count ?? ""), 'test.md must say "COUNT: <how many bugs>"');
      const caused = listed === "none" ? [] : (listed ?? "").split(/, */).map(Number);
      require(caused.every(
        (n) => n >= 1 && n <= Number(count),
      ), 'test.md must say "CAUSED: none", or the numbers of the bugs this change caused');
      const bugs = Array.from({ length: Number(count) }, (_, index) => {
        const file = `bug-${index + 1}.md`;
        return { ...parseBug(read(file), file), caused: caused.includes(index + 1) };
      });
      return analysed("tested, with bugs", { found: bugs });
    }

    case "analysis": {
      const lessons = header(read("performance.md") ?? "").LESSONS;
      require(/^\d+$/.test(lessons ?? ""), 'performance.md must open with "LESSONS: <number>"');
      return { stage: "delivered", why: job.outcome };
    }

    default:
      throw new Refused(`nothing follows ${job.stage} by itself`);
  }
}

/** What the gate last said of the job: in this round, or before it when only the text changed. */
function lastGate(read, job) {
  for (let round = job.round; round > 0; round -= 1) {
    const checks = read(`round-${round}/checks.md`);
    if (checks) return header(checks);
  }
  return {};
}

/** Reviews and the hand-over only count for the commit the gate passed. */
export function requireGated(read, job, tree) {
  const { COMMIT: gated } = lastGate(read, job);
  require(tree.clean, "the worktree has uncommitted changes");
  require(gated === tree.head, `the gate judged ${gated}, and HEAD is ${tree.head}`);
}

/** What a person's feedback starts again, as the fields of the job that change. */
export function afterFeedback(job) {
  if (job.stage === "needs-info") return { stage: "intake" };
  require(ASKING.has(
    job.stage,
  ), `feedback goes to a job that waits for a person, and this one is in ${job.stage}`);
  // What was merged is settled: a person's words are for the test that stopped.
  if (job.merge) return { stage: "test" };
  // Blocked before anything was built: the plan is what the feedback changes.
  if (job.round === 0) return { stage: "plan" };
  return { stage: "build", round: job.round + 1, roundLimit: job.round + MAX_ROUNDS };
}

/** The developer approved the planned design: the build starts from it. */
export function afterApproval(job) {
  require(job.stage === "needs-design", `#${job.issue} has no design waiting, it is in ${job.stage}`);
  return { stage: "build", round: 1, designApproved: true, why: "the developer approved the design" };
}

/** What the orchestrator does now: agents to start, a command to run, or who the job waits for. */
export function action(job, has) {
  const round = `round-${job.round}`;
  const context = [
    `Issue: #${job.issue}.`,
    `Job folder: ${job.folder}.`,
    `Worktree: ${job.worktree}.`,
    job.branch && !job.merge && `Branch: ${job.branch}.`,
    job.round > 0 && `Round: ${job.round}.`,
    job.merge && `Pull request: ${job.url}, merged as ${job.merge}.`,
    job.served && `The test environment runs ${job.served}.`,
    job.bug && "It is a bug.",
    job.feedback > 0 && `Read feedback-${job.feedback}.md, from the developer, first.`,
  ].filter(Boolean);
  const spawn = (agent, model) => ({
    agent: `factory-${agent}`,
    ...(model && { model }),
    prompt: context.join(" "),
  });

  switch (job.stage) {
    case "intake":
      return { spawn: [spawn("intake")] };
    case "plan":
      return { spawn: [spawn("planner")] };
    case "build":
      return { spawn: [spawn("builder")] };
    case "gate":
      return { run: `node scripts/factory/gate.mjs ${job.issue}` };
    case "review":
      return {
        spawn: Object.entries(job.reviewers)
          .filter(([name]) => !has(`${round}/review-${name}.md`))
          .map(([name, model]) => spawn(`reviewer-${name}`, model)),
      };
    case "verify":
      return { spawn: [spawn("verifier")] };
    case "hand-over":
      return { run: `node scripts/factory/job.mjs hand-over ${job.issue}` };
    case "test":
      return { spawn: [spawn("tester")] };
    case "analysis":
      return { spawn: [spawn("analyst")] };
    default:
      return { wait: job.why };
  }
}

// ---- What the developer may ask of a job from the dashboard ------------------------------------

/** A stage that stopped with `needs-human`, and the files its agents or script write, to run again. */
const AGAIN = {
  plan: () => ["plan.md"],
  build: (round) => [`${round}/build.md`],
  gate: (round) => [`${round}/checks.md`],
  // Only the reviewers that did not pass start again.
  review: (round, read, job) =>
    Object.keys(job.reviewers ?? {})
      .map((name) => `${round}/review-${name}.md`)
      .filter((file) => header(read(file) ?? "").VERDICT !== "PASS"),
  verify: (round) => [`${round}/handover.md`],
  test: () => ["test.md"],
};

/** The stage a job that needs a person stopped in, when it can simply run again, or null. */
export function stoppedIn(job) {
  if (job.stage !== "needs-human") return null;
  const last = job.history.findLast(({ stage }) => stage !== "needs-human");
  return last && AGAIN[last.stage] ? last.stage : null;
}

/** The files to put aside before the stage a job stopped in runs again. */
export function againFiles(job, read) {
  const stage = stoppedIn(job);
  require(stage, `#${job.issue} did not stop in a stage that can run again`);
  return AGAIN[stage](`round-${job.round}`, read, job);
}

/**
 * What the developer may ask of a job now: `pause` one at work, which stops before its next step;
 * `resume` one paused; `retry` the stage that stopped and needs them; `approve` the design that waits
 * for them; `drop` any that is not finished.
 */
export function controlsFor(job) {
  if (FINISHED.has(job.stage)) return [];
  if (job.stage === "paused") return ["resume", "drop"];
  if (job.stage === "needs-design") return ["approve", "drop"];
  if (stoppedIn(job)) return ["retry", "drop"];
  if (WAITING.has(job.stage)) return ["drop"];
  return ["pause", "drop"];
}
