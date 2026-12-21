#!/usr/bin/env node
// Which commit the test environment runs, once its deployment succeeded. The project's
// factory.config.mjs says how to tell (`deployment.commit()`): a version file the app serves, the
// last successful run of a deploy workflow, an API's health answer. A deployment that failed, was
// skipped or rolled back must answer null, or the commit before it.
//
//   node scripts/factory/deployed.mjs <merge>...   { commit, has }: which merges the environment runs
//
// The jobs and the dashboard ask it in a process of their own, so that a commit() that waits on a
// server, or is async, never holds them.
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { Refused } from "./pipeline.mjs";
import { git, REPO, run } from "./state.mjs";

const within = (commit, other) =>
  spawnSync("git", ["merge-base", "--is-ancestor", commit, other], { cwd: REPO }).status === 0;

/** What a deployment does not run unless the project says otherwise: its documents. */
const documentsOnly = (paths) => paths.every((path) => /^docs\/|\.md$/.test(path));

/** Whether the project has a test environment that merges deploy to. */
export const hasEnvironment = () => Boolean(config().deployment?.commit);

/** Whether anything the merge changed runs in the test environment. */
export function runsThere(merge) {
  const paths = git(REPO, "diff", "--name-only", `${merge}^1`, merge).split("\n").filter(Boolean);
  const affects = config().deployment?.affects ?? ((changed) => !documentsOnly(changed));
  return affects(paths);
}

/** Which of the merges the test environment runs, with its commit. */
export async function onEnvironment(merges) {
  const commit = hasEnvironment() ? await config().deployment.commit() : null;
  if (!commit) return { commit: null, has: [] };
  // The environment may run a commit this machine has not seen yet.
  git(REPO, "fetch", "--quiet", "origin", "main");
  return { commit, has: merges.filter((merge) => within(merge, commit)) };
}

/**
 * The commit the test environment runs when that has the job's merge in it. Null before, and while
 * the environment does not answer, as during a deployment.
 */
export function deployed(job) {
  try {
    const { commit, has } = JSON.parse(run("node", [import.meta.filename, job.merge]));
    return has.includes(job.merge) ? commit : null;
  } catch (error) {
    if (error instanceof Refused || error instanceof SyntaxError) return null;
    throw error;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  console.log(JSON.stringify(await onEnvironment(process.argv.slice(2))));
}
