// A job's review brief: one page for the person who reviews its pull request, gathered from what the
// agents wrote. Where to look first, every criterion with its evidence, what each review asked and
// what the next round did about it, the gaps the pull request states, the files it changes, and how
// to try it. It adds nothing of its own: each part names the file it comes from.
import { driftLines, driftOf } from "./design.mjs";
import { header, section } from "./pipeline.mjs";

const VERDICTS = { PASS: "passed", CHANGES: "asked for changes", TEXT: "asked to correct the text" };
const thousands = (count) => `${Math.round(count / 1000)}k`;

/** The latest round, from the last back, whose `file` exists, as [round, text]. */
function latest(job, read, file) {
  for (let round = job.round; round > 0; round -= 1) {
    const text = read(`round-${round}/${file}`);
    if (text) return [round, text];
  }
  return [null, null];
}

/** The first paragraph of a section, for what only needs saying in short. */
const firstParagraph = (text) => text?.split(/\n\s*\n/)[0] ?? null;

function opening(job, tokens) {
  const facts = [
    job.url && `[The pull request](${job.url}), and [its diff](${job.url}/files)`,
    job.branch && `branch \`${job.branch}\``,
    job.risk && `${job.risk} risk`,
    job.round > 0 && `round ${job.round} of ${job.roundLimit}`,
    tokens && `${thousands(tokens.written)} tokens written`,
  ].filter(Boolean);
  return [`# #${job.issue} ${job.title}`, `${facts.join(" · ")}.`];
}

function rounds(job, read) {
  const parts = [];
  for (let round = 1; round <= job.round; round += 1) {
    const folder = `round-${round}`;
    const gate = header(read(`${folder}/checks.md`) ?? "").GATE;
    const reviews = Object.keys(job.reviewers ?? {})
      .map((name) => [name, read(`${folder}/review-${name}.md`)])
      .filter(([, text]) => text);
    const said = reviews.map(([name, text]) => `${name} ${VERDICTS[header(text).VERDICT] ?? "answered"}`);
    const summary = [
      gate && `The gate ${gate === "PASS" ? "passed" : "failed"}.`,
      said.length > 0 && `Reviews: ${said.join(", ")}.`,
    ].filter(Boolean);
    if (summary.length === 0) continue;
    parts.push(`### Round ${round}`, summary.join(" "));
    for (const [name, text] of reviews) {
      const findings = section(text, "Findings");
      if (header(text).VERDICT !== "PASS" && findings) parts.push(`**What ${name} found:**`, findings);
    }
    const next = section(read(`round-${round + 1}/build.md`) ?? "", "Done");
    if (next) parts.push(`**What round ${round + 1} did about it:**`, next);
  }
  return parts.length > 0 ? ["## How the rounds went", ...parts] : [];
}

function forTheReviewer(job, read) {
  // A reviewer checks only its findings after round 1, so its notes may be from an earlier one.
  const notesOf = (name) => {
    for (let round = job.round; round > 0; round -= 1) {
      const notes = section(read(`round-${round}/review-${name}.md`) ?? "", "Notes");
      if (notes && notes !== "None.") return notes;
    }
    return null;
  };
  const notes = Object.keys(job.reviewers ?? {})
    .map((name) => [name, notesOf(name)])
    .filter(([, text]) => text)
    .flatMap(([name, text]) => [`**From the ${name} review:**`, text]);
  const plan = read("plan.md") ?? "";
  const limits = section(plan, "Limits");
  const assumptions = section(plan, "Assumptions");
  const parts = [
    ...notes,
    limits && "**Gaps the plan left, which the pull request states:**",
    limits,
    assumptions && "**Choices the issue left open:**",
    assumptions,
  ].filter(Boolean);
  return parts.length > 0 ? ["## For the pull request's reviewer", ...parts] : [];
}

function changedFiles(files) {
  if (!files || files.length === 0) return [];
  const sum = (key) => files.reduce((all, file) => all + (file[key] ?? 0), 0);
  const count = (value) => (value === null ? "binary" : String(value));
  return [
    "## Changed files",
    [
      "| File | Added | Removed |",
      "| --- | --- | --- |",
      ...files.map(({ path, added, removed }) => `| \`${path}\` | ${count(added)} | ${count(removed)} |`),
      `| **${files.length} files** | **${sum("added")}** | **${sum("removed")}** |`,
    ].join("\n"),
  ];
}

function tryIt(job, checks, here) {
  const lines = here
    ? [`cd ${job.worktree}   # the branch is checked out here`]
    : job.merge
      ? [`git switch --detach ${job.merge}   # merged`]
      : job.branch
        ? [`git fetch origin ${job.branch} && git switch ${job.branch}`]
        : [];
  if (lines.length === 0) return [];
  const commands = checks.map(([name, command]) => `${command}   # ${name}`);
  return [
    "## Try it yourself",
    [
      "~~~sh",
      ...lines,
      ...commands,
      "~~~",
    ].join("\n"),
    commands.length > 0 ? "The commands are the checks the gate ran for these files." : null,
  ].filter(Boolean);
}

/**
 * The rules the agents challenged: an accepted decision, a boundary or a rule of the project that a
 * better design would change. A rule holds until a person changes it, so each waits for the developer
 * here, from the plan and from each reviewer's latest word.
 */
function challenges(job, read) {
  const latest = (name) => {
    for (let round = job.round; round > 0; round -= 1) {
      const text = section(read(`round-${round}/review-${name}.md`) ?? "", "Challenges");
      if (text && text !== "None.") return text;
    }
    return null;
  };
  const planned = section(read("plan.md") ?? "", "Challenges");
  const parts = [
    ...(planned && planned !== "None." ? ["**From the plan:**", planned] : []),
    ...Object.keys(job.reviewers ?? {})
      .map((name) => [name, latest(name)])
      .filter(([, text]) => text)
      .flatMap(([name, text]) => [`**From the ${name} review:**`, text]),
  ];
  return parts.length > 0
    ? [
        "## Rules challenged",
        "Each holds until you change it: approve a decision record that replaces it, edit the rule, or leave it.",
        ...parts,
      ]
    : [];
}

/**
 * The design, for the reviewer: whether the developer approved it before the build, and where the
 * branch left it. The diagrams are on the job's Design page, and `job design` prints them.
 */
function design(job, designs) {
  const { planned, built } = designs ?? {};
  if (!planned) return [];
  const approval =
    job.design === "review" && job.designApproved
      ? `The developer approved the planned design before the build (${job.designWhy ?? "it was asked for"}).`
      : "Nobody reviewed the planned design before the build.";
  return [
    "## The design",
    [
      approval,
      "Where the branch left the plan, file by file and import by import:",
      built ? driftLines(driftOf(planned, built)) : "The branch cannot be read, so this is not known.",
      `Both designs are drawn on the job's Design page, and \`node scripts/factory/job.mjs design ${job.issue}\` prints them.`,
    ].join("\n\n"),
  ];
}

/**
 * The brief, as Markdown. `read(file)` reads the job's folder; `files` are the changed files as
 * [{ path, added, removed }], or null; `checks` the gate's [name, command] for them; `here` says the
 * worktree still holds the branch; `designs` the planned and the built design, as design.mjs reads them.
 */
export function brief(job, read, { files = null, checks = [], here = false, tokens = null, designs = null } = {}) {
  const [verified, handover] = latest(job, read, "handover.md");
  const look = section(handover ?? "", "For the developer");
  const criteria = section(handover ?? "", "Criteria");
  const gate = latest(job, read, "checks.md")[1];
  const touched = section(gate ?? "", "Requirements this change touches");
  const why = firstParagraph(section(read("intake.md") ?? "", "Why"));
  return `${[
    ...opening(job, tokens),
    "## Where to look first",
    look ?? "The verifier has not said yet: it writes this once every review passed.",
    ...(criteria
      ? [`## The criteria, as verified in round ${verified}`, criteria]
      : ["## The criteria", "Not verified yet."]),
    ...(why ? ["## Why this risk", why] : []),
    ...design(job, designs),
    ...challenges(job, read),
    ...rounds(job, read),
    ...forTheReviewer(job, read),
    ...(touched ? ["## Requirements this change touches", touched] : []),
    ...changedFiles(files),
    ...tryIt(job, checks, here),
  ].join("\n\n")}\n`;
}

/** Whether a job has enough for a brief: something built. */
export const hasBrief = (job) => job.round > 0;
