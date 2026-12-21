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
import { config } from "./config.mjs";
import { builtDesign, plannedDesign } from "./design.mjs";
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

/**
 * Where a job's branch can be read with Git: its worktree while it is there, else its merge on main;
 * null when neither is. `range` is what the branch changed, `show(path)` a file of its tip, or null.
 */
export function branchOf(job) {
  const here = !job.merge && existsSync(job.worktree);
  if (!job.merge && !here) return null;
  const cwd = here ? job.worktree : REPO;
  const tip = job.merge ?? "HEAD";
  const ask = (...args) =>
    execFileSync("git", args, {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      maxBuffer: 64 * 1024 * 1024,
    });
  return {
    here,
    tip,
    range: job.merge ? [`${job.merge}^`, job.merge] : ["origin/main...HEAD"],
    ask,
    show: (path) => {
      try {
        return here ? readFileSync(join(cwd, path), "utf8") : ask("show", `${tip}:${path}`);
      } catch {
        return null;
      }
    },
  };
}

// What is no part of a design: tests, documents, and what tools write.
const NOT_DESIGN = [/\.md$/, /(^|\/)(package-lock\.json|pnpm-lock\.yaml|yarn\.lock|[\w.-]+\.lock)$/, /__snapshots__\//];

/** The design a job's branch has, drawn from its diff and imports, or null when Git cannot say. */
export function builtDesignOf(job) {
  const branch = branchOf(job);
  if (!branch) return null;
  try {
    const lines = (...args) => branch.ask(...args).trim().split("\n").filter(Boolean);
    const changes = lines("diff", "--name-status", "--no-renames", ...branch.range).map((line) => {
      const [status, path] = line.split("\t");
      return { status, path };
    });
    if (changes.length === 0) return null;
    const files = new Set(lines("ls-tree", "-r", "--name-only", branch.tip));
    const ignore = (path) => config().tests.file.test(path) || NOT_DESIGN.some((pattern) => pattern.test(path));
    return builtDesign(changes, { files, read: branch.show, ignore });
  } catch {
    return null;
  }
}

/** A job's designs: the one plan.md draws, and once something is built, the branch's. */
export function designsOf(job) {
  return {
    planned: plannedDesign(readerOf(job)("plan.md")),
    built: job.round > 0 ? builtDesignOf(job) : null,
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
