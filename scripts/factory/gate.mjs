#!/usr/bin/env node
// The factory's gate: whether a job's branch passes the repository's own checks, decided by their
// exit codes and by nobody's opinion. factory.config.mjs says which checks the changed paths need
// (`checks`): what CI runs for the same paths.
//
//   node scripts/factory/gate.mjs <issue>
//
// Writes round-<n>/checks.md, with a log per check beside it. Exit 0 is PASS and 1 is FAIL, which
// costs the builder a round. Exit 2 means the machine is not ready: nothing is written, and the job
// waits where it is.
import { spawnSync } from "node:child_process";
import { closeSync, existsSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { connect } from "node:net";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { surfacesOf, testChanges } from "./changes.mjs";
import { config } from "./config.mjs";
import { brokenIn, brokenLine, changesOf, knowledge, rewrittenAdrs } from "./knowledge.mjs";
import { Refused } from "./pipeline.mjs";
import { lastProof, proofSection, prove, requirementsOf, snapshot, touchedBy } from "./proof.mjs";
import { leaveOnSignals, servicesNeeded, startServices } from "./services.mjs";
import { alive, conflictsWithMain, FACTORY, git, loadJob, main } from "./state.mjs";

const TAIL = 60;

/**
 * What judges a branch, and what instructs the agents (`protected`). A branch that changes one of
 * these cannot be judged by it, so that work is a person's.
 */
export const protectedPaths = (paths, { recordApproved = false } = {}) => {
  // The boundaries judge a branch's imports, and the lessons are the developer's decisions. A rule may
  // be challenged, though: a branch whose decision record the developer approved with its design may
  // change the boundaries that record changes. The reviewers read that change like any other.
  const { boundaries, lessons } = knowledge();
  const exact = [recordApproved ? null : boundaries, lessons].filter(Boolean);
  return paths.filter(
    (path) => config().protected.some((prefix) => path.startsWith(prefix)) || exact.includes(path),
  );
};

/** Whether a branch adds the decision record its plan drafted, when the project keeps them. */
export const recordMissing = (drafted, changes) => {
  const folder = knowledge().adrs?.replace(/\/+$/, "");
  return Boolean(drafted && folder && !changes.some(({ status, path }) => status === "A" && path.startsWith(`${folder}/`)));
};

/**
 * The checks the changed paths need, as [name, command], run one after another: side by side they
 * load the machine enough to fail interface tests that pass on a quiet one, and cost a round.
 */
export const checksFor = (paths) => config().checks(paths.filter(Boolean));

function answers({ host, port }) {
  return new Promise((resolve) => {
    const socket = connect({ host, port, timeout: 3000 });
    const done = (result) => {
      socket.destroy();
      resolve(result);
    };
    socket.on("connect", () => done(true));
    socket.on("timeout", () => done(false));
    socket.on("error", () => done(false));
  });
}

/** Stops when the browser tests would reach another checkout's server. */
async function requireFreePorts() {
  for (const port of config().ports) {
    if (await answers({ host: "127.0.0.1", port })) {
      throw new Refused(
        `port ${port} is in use, and the browser tests start their own server there`,
      );
    }
  }
}

/** One gate at a time: they share the browser tests' ports, and the machine. */
async function lock() {
  const file = join(FACTORY, "gate.lock");
  for (;;) {
    try {
      const handle = openSync(file, "wx");
      writeFileSync(handle, String(process.pid));
      closeSync(handle);
      process.on("exit", () => rmSync(file, { force: true }));
      leaveOnSignals();
      return;
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
    const holder = Number(readFileSync(file, "utf8"));
    if (holder && !alive(holder)) rmSync(file, { force: true });
    else await sleep(5000);
  }
}

function runCheck(name, command, worktree, folder, env) {
  const started = Date.now();
  const log = join(folder, `${name}.log`);
  const output = openSync(log, "w");
  // CI=1 makes the browser tests refuse a server that is already running, which would be serving
  // another checkout's code.
  const { status } = spawnSync("sh", ["-c", command], {
    cwd: worktree,
    stdio: ["ignore", output, output],
    env: { ...process.env, ...env, CI: "1" },
  });
  closeSync(output);
  const tail = readFileSync(log, "utf8").trimEnd().split("\n").slice(-TAIL).join("\n");
  return {
    name,
    command,
    passed: status === 0,
    seconds: Math.round((Date.now() - started) / 1000),
    tail,
  };
}

/** checks.md: first the verdict, the commit and its surfaces, which is what the pipeline reads. */
export function report({
  commit,
  surfaces,
  conflicts,
  guarded,
  tests,
  results,
  proof = null,
  broken = [],
  unrecorded = false,
}) {
  const failed = results.filter((result) => !result.passed);
  const pass = failed.length + conflicts.length + guarded.length + broken.length === 0 && !unrecorded;
  return [
    `GATE: ${pass ? "PASS" : "FAIL"}\nCOMMIT: ${commit}\nSURFACES: ${surfaces.join(", ") || "none"}`,
    results.length > 0 &&
      [
        "| Check | Result | Seconds |",
        "| --- | --- | --- |",
        ...results.map(
          (r) => `| \`${r.command}\` | ${r.passed ? "pass" : "**fail**"} | ${r.seconds} |`,
        ),
      ].join("\n"),
    conflicts.length > 0 &&
      `## Conflicts with origin/main\n\nMerge \`origin/main\` into the branch and resolve:\n\n${conflicts.map((p) => `- ${p}`).join("\n")}`,
    guarded.length > 0 &&
      `## Protected files changed\n\nA factory job may not change these. Restore them, or report the build as BLOCKED:\n\n${guarded.map((p) => `- ${p}`).join("\n")}`,
    broken.length > 0 &&
      `## Imports that break a boundary\n\nThe branch adds these, and ${knowledge().boundaries} forbids them. Reach what they need another way, or report the build as BLOCKED when the plan needs them:\n\n${broken.map((one) => `- ${one}`).join("\n")}`,
    unrecorded &&
      `## Decision record missing\n\nThe plan drafted \`adr.md\`, and the developer approved it with the design. Add it to ${knowledge().adrs}/ as the next record: \`node scripts/factory/knowledge.mjs adr-file "<title>"\` gives its path.`,
    proof,
    tests.length > 0 &&
      `## Tests to account for\n\nThese were there before and are gone, stand aside or ask for something else. The gate cannot tell\nwhy: the builder says in build.md, and the code reviewer checks it.\n\n${tests.map((t) => `- ${t}`).join("\n")}`,
    ...failed.map(
      (r) => `## ${r.name} failed\n\nThe end of \`${r.name}.log\`:\n\n~~~text\n${r.tail}\n~~~`,
    ),
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}

async function gate(issue) {
  const job = loadJob(issue);
  if (job.stage !== "gate") throw new Refused(`#${issue} is in ${job.stage}, not gate`);
  const { worktree } = job;
  const folder = join(job.folder, `round-${job.round}`);
  const commit = git(worktree, "rev-parse", "HEAD");
  const conflicts = conflictsWithMain(worktree);
  const diff = (...options) =>
    git(worktree, "diff", "--no-renames", ...options, "origin/main...HEAD");
  const paths = diff("--name-only").split("\n");
  const changes = changesOf((...args) => git(worktree, ...args));
  // What a branch changes in an accepted decision, besides its status, is a person's to change.
  const linesOf = (path) =>
    git(worktree, "diff", "--no-renames", "-U0", "--no-color", "origin/main...HEAD", "--", path)
      .split("\n")
      .filter((line) => /^[+-](?![+-]{2} )/.test(line))
      .map((line) => line.slice(1));
  const drafted = existsSync(join(job.folder, "adr.md"));
  const recordApproved = drafted && Boolean(job.designApproved);
  const guarded = [...protectedPaths(paths, { recordApproved }), ...rewrittenAdrs(changes, linesOf)];
  const broken = (await brokenIn(worktree)).map((one) => brokenLine(one));
  const unrecorded = recordMissing(drafted, changes);

  const { touched, removed } = touchedBy(
    requirementsOf(snapshot(worktree, "HEAD")),
    requirementsOf(snapshot(worktree, "origin/main")),
    paths,
  );
  // Tests that need a service may skip without it, also when only a spec cites them.
  const testFiles = touched.flatMap(({ proofs }) => proofs.flatMap(({ files }) => files));
  const results = [];
  let env = {};
  // A branch that conflicts or changes its own judge goes back at once; the checks take long.
  if (conflicts.length + guarded.length === 0) {
    await lock();
    await requireFreePorts();
    env = servicesNeeded(paths, testFiles) ? startServices() : {};
    for (const [name, command] of checksFor(paths)) {
      const result = runCheck(name, command, worktree, folder, env);
      console.log(`${result.passed ? "pass" : "FAIL"} ${name} (${result.seconds} s)`);
      results.push(result);
    }
  }
  // What the requirements the branch touches say now, once its tests all passed: the same tests again,
  // read one by one, so a skipped one shows.
  let proof = null;
  if (results.length > 0 && results.every((result) => result.passed)) {
    const proved = prove(touched, { cwd: worktree, folder, env });
    writeFileSync(join(folder, "proof.json"), `${JSON.stringify(proved, null, 2)}\n`);
    proof = proofSection({ touched, removed, proved, main: lastProof() });
  }
  const tests = testChanges(diff("--unified=0", "--no-ext-diff", "--no-color"));
  const surfaces = surfacesOf(paths);
  const text = report({ commit, surfaces, conflicts, guarded, tests, results, proof, broken, unrecorded });
  writeFileSync(join(folder, "checks.md"), text);
  console.log(text.split("\n", 1)[0]);
  process.exitCode = text.startsWith("GATE: PASS") ? 0 : 1;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(([issue]) => {
    if (!/^\d+$/.test(issue ?? "")) throw new Refused("use: gate.mjs <issue>");
    return gate(Number(issue));
  });
}
