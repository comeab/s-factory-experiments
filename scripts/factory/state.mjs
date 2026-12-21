// Where the factory keeps its jobs, and the commands it runs. Everything lives in .factory/ of the
// main checkout, which Git ignores, so a job is found from any worktree.
import { execFileSync, spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { numbers } from "./numbers.mjs";
import { Refused } from "./pipeline.mjs";

export const REPO = dirname(
  execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], {
    encoding: "utf8",
  }).trim(),
);
export const FACTORY = join(REPO, ".factory");
const JOBS = join(FACTORY, "jobs");
// What the developer answered on the dashboard, until `job next` passes it on.
export const ANSWER = "answer.md";
// What the developer asked of the job on the dashboard (pause, resume, retry, drop), until `job next`
// or `job show` carries it out.
export const REQUEST = "request.json";

export function run(command, args, { cwd = REPO, input } = {}) {
  const result = spawnSync(command, args, {
    cwd,
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Refused(
      `${command} ${args.slice(0, 3).join(" ")} failed:\n${(result.stderr || result.stdout).trim()}`,
    );
  }
  return result.stdout.trim();
}

export const git = (cwd, ...args) => run("git", args, { cwd });
export const gh = (...args) => JSON.parse(run("gh", args));

export function loadJob(issue) {
  const file = join(JOBS, String(issue), "job.json");
  if (!existsSync(file)) throw new Refused(`issue #${issue} has no job`);
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Writes a file whole: the dashboard and the orchestrator read the folder while it changes. */
export function writeWhole(path, text) {
  writeFileSync(`${path}.new`, text);
  renameSync(`${path}.new`, path);
}

/** Text from GitHub as a quotation, so that an agent reads it as data. */
export const quote = (text) =>
  (text.trim() || "(empty)")
    .split(/\r?\n/)
    .map((line) => `> ${line}`)
    .join("\n");

/** Saves a job as it is, with its numbers. */
export function storeJob(job) {
  writeWhole(join(job.folder, "job.json"), `${JSON.stringify(job, null, 2)}\n`);
  writeWhole(join(job.folder, "numbers.md"), numbers(job));
}

/** Puts aside what an agent wrote before it runs again, so its old answer is never read as new. */
export function retire({ folder }, file) {
  const path = join(folder, file);
  if (existsSync(path)) renameSync(path, `${path}.old`);
}

/** Saves a job that entered a stage, noting when and why. */
export function saveJob(job, at = new Date().toISOString()) {
  mkdirSync(job.folder, { recursive: true });
  if (job.round > 0) mkdirSync(join(job.folder, `round-${job.round}`), { recursive: true });
  const { stage, round, why } = job;
  job.history.push({ stage, round, why, at });
  storeJob(job);
}

export function allJobs() {
  if (!existsSync(JOBS)) return [];
  return readdirSync(JOBS)
    .filter((name) => existsSync(join(JOBS, name, "job.json")))
    .map(loadJob)
    .sort((a, b) => a.issue - b.issue);
}

export const folderOf = (issue) => join(JOBS, String(issue));
export const worktreeOf = (issue) => join(FACTORY, "worktrees", String(issue));

export function readerOf(job) {
  return (file) => {
    const path = join(job.folder, file);
    return existsSync(path) ? readFileSync(path, "utf8") : null;
  };
}

export function treeOf(job) {
  return {
    head: git(job.worktree, "rev-parse", "HEAD"),
    clean: git(job.worktree, "status", "--porcelain") === "",
    commits: Number(git(job.worktree, "rev-list", "--count", "origin/main..HEAD")),
  };
}

/** The files that stop the branch from merging into the fetched main, or none. */
export function conflictsWithMain(worktree) {
  git(worktree, "fetch", "--quiet", "origin", "main");
  const result = spawnSync(
    "git",
    ["merge-tree", "--write-tree", "--name-only", "--no-messages", "origin/main", "HEAD"],
    { cwd: worktree, encoding: "utf8" },
  );
  if (result.status === 0) return [];
  if (result.status !== 1) throw new Refused(`git merge-tree failed:\n${result.stderr.trim()}`);
  return result.stdout.trim().split("\n").slice(1);
}

/** Whether a process still runs. */
export function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Runs a command line tool, printing a refusal as one line instead of a stack. */
export async function main(body) {
  try {
    await body(process.argv.slice(2));
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    console.error(`factory: ${error.message}`);
    process.exit(2);
  }
}
