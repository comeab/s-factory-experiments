#!/usr/bin/env node
// Turns sources of desires into requirements: an agent writes them in docs/desired/<item>.md and the
// source's record, the script checks that every paragraph is accounted for, and another agent checks
// the words against the source, round after round until it finds no gap. The developer reads what was
// written and commits it. The rules are in docs/desired/README.md.
//
//   node scripts/factory/formalize.mjs start <source>... | --all   open these sources
//   node scripts/factory/formalize.mjs next     say which agents to start, as each one finishes
//   node scripts/factory/formalize.mjs resume   the same in a new session, whose agents are gone
//
// It writes in the checkout it runs from. One formalizer works at a time, as two would write the same
// items' files; checkers only read.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import {
  allSources,
  checkRepository,
  DESIRED,
  desiredRequirements,
  fingerprint,
  ledgerOf,
} from "./desired.mjs";
import { header, Refused } from "./pipeline.mjs";
import { FACTORY, main } from "./state.mjs";

const FOLDER = join(FACTORY, "formal");
const CHECKERS = 3;
const ROUNDS = 3;

const folderOf = (source) => join(FOLDER, source.replace("/", "-"));

/** Where a source stands, from its files alone; `job` is what the script keeps of it. */
export function stepOf({ ledger, problems, check, print }, job) {
  if (job.busy) return { step: "busy" };
  if (problems.some((one) => one.includes("a conflict waits for a decision")))
    return { step: "conflict", why: problems };
  if (ledger === null) return { step: "write" };
  if (problems.length > 0) return { step: "write", why: problems };
  const fields = check === null ? {} : header(check);
  if (fields.FILE !== print) return { step: "check" };
  if (fields.CHECK === "FAITHFUL") return { step: "ready" };
  return { step: "write", gaps: true };
}

/** The problems that are a source's to fix: its own, and those of the items' files. */
export const problemsFor = (source, problems) =>
  problems.filter(
    (one) =>
      one.includes(`${source} `) ||
      one.includes(ledgerOf(source)) ||
      (one.startsWith(`${DESIRED}/`) && !one.startsWith(`${DESIRED}/sources/`)),
  );

const cites = (one, source) =>
  [
    ...one.sources,
    ...one.amended.map((change) => change.cite),
    ...one.withdrawn.map((change) => change.cite),
  ].some((cite) => cite?.startsWith(`${source} `));

function statusOf(source, root, problems) {
  const ledgerPath = join(root, ledgerOf(source));
  const folder = folderOf(source);
  const checkFile = join(folder, "check.md");
  const ledger = existsSync(ledgerPath) ? readFileSync(ledgerPath, "utf8") : null;
  const desired = readdirSync(join(root, DESIRED))
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => join(root, DESIRED, name));
  // What the checker reads: the record, and every requirement that cites the source.
  const mine = desiredRequirements((path) => readFileSync(path, "utf8"), desired).filter((one) =>
    cites(one, source),
  );
  return {
    folder,
    checkFile,
    ledgerPath,
    ledger,
    print: fingerprint([ledger ?? "", JSON.stringify(mine)]),
    problems: problemsFor(source, problems),
    check: existsSync(checkFile) ? readFileSync(checkFile, "utf8") : null,
  };
}

const jobOf = (folder) => JSON.parse(readFileSync(join(folder, "job.json"), "utf8"));
const saveJob = (folder, job) =>
  writeFileSync(join(folder, "job.json"), `${JSON.stringify(job, null, 2)}\n`);

function promptFor(source, status, step, root) {
  const common = [`Source: ${source}.`, `Record: ${status.ledgerPath}.`, `Checkout: ${root}.`];
  if (step.step === "check")
    return {
      agent: "factory-formal-checker",
      prompt: [...common, `Write: ${status.checkFile}, with FILE: ${status.print}.`].join(" "),
    };
  return {
    agent: "factory-formalizer",
    prompt: [
      ...common,
      step.gaps && `Correct the gaps of ${status.checkFile}.`,
      step.why && `The check refuses it: ${step.why.join("; ")}.`,
    ]
      .filter(Boolean)
      .join(" "),
  };
}

/** Prints the agents to start, what is ready for the developer, and what waits for a person. */
function print() {
  const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
  process.chdir(root);
  mkdirSync(DESIRED, { recursive: true });
  const problems = checkRepository();
  const jobs = (existsSync(FOLDER) ? readdirSync(FOLDER) : [])
    .filter((name) => existsSync(join(FOLDER, name, "job.json")))
    .map((name) => [join(FOLDER, name), jobOf(join(FOLDER, name))]);
  const statuses = new Map(
    jobs.map(([, job]) => [job.source, statusOf(job.source, root, problems)]),
  );
  // An agent is done when what it writes has changed since it started.
  for (const [, job] of jobs) {
    const status = statuses.get(job.source);
    if (job.busy === "write" && status.print !== job.from) job.busy = null;
    if (job.busy === "check" && header(status.check ?? "").FILE === status.print) job.busy = null;
  }
  let writing = jobs.filter(([, job]) => job.busy === "write").length;
  let checking = jobs.filter(([, job]) => job.busy === "check").length;
  const [spawn, ready, asks] = [[], [], []];
  for (const [folder, job] of jobs) {
    const status = statuses.get(job.source);
    const step = stepOf(status, job);
    if (step.step === "ready") ready.push({ source: job.source, record: status.ledgerPath });
    else if (step.step === "conflict")
      asks.push({ source: job.source, why: step.why.filter((one) => one.includes("conflict")) });
    else if (step.step === "write" && job.round >= ROUNDS)
      asks.push({
        source: job.source,
        why: [`refused or with gaps after ${ROUNDS} rounds`, ...(step.why ?? [status.checkFile])],
      });
    else if (step.step === "write" && writing === 0) {
      writing += 1;
      job.round += 1;
      spawn.push(promptFor(job.source, status, step, root));
      Object.assign(job, { busy: "write", from: status.print });
    } else if (step.step === "check" && checking < CHECKERS) {
      checking += 1;
      spawn.push(promptFor(job.source, status, step, root));
      Object.assign(job, { busy: "check", from: status.print });
    }
    saveJob(folder, job);
  }
  console.log(JSON.stringify({ spawn, writing, checking, ready, asks }, null, 2));
}

function start(names) {
  const sources = allSources();
  const chosen = names.includes("--all")
    ? sources.filter((one) => !existsSync(ledgerOf(one.id))).map((one) => one.id)
    : names;
  const unknown = chosen.filter((name) => !sources.some((one) => one.id === name));
  if (unknown.length > 0)
    throw new Refused(`no source ${unknown.join(", ")}: see node scripts/factory/desired.mjs sources`);
  for (const source of chosen) {
    const folder = folderOf(source);
    mkdirSync(folder, { recursive: true });
    if (!existsSync(join(folder, "job.json"))) saveJob(folder, { source, round: 0, busy: null });
  }
  print();
}

function resume() {
  for (const name of existsSync(FOLDER) ? readdirSync(FOLDER) : []) {
    const folder = join(FOLDER, name);
    if (existsSync(join(folder, "job.json"))) saveJob(folder, { ...jobOf(folder), busy: null });
  }
  print();
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(([command, ...rest]) => {
    if (command === "start") return start(rest);
    if (command === "next") return print();
    if (command === "resume") return resume();
    throw new Refused("use: formalize.mjs start <source>... | --all, next, or resume");
  });
}
