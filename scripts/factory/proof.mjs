#!/usr/bin/env node
// Whether each requirement of docs/specs holds: the tests its `Proofs` cite, run, and read back one by
// one. A requirement is proven when every one of them passed, not proven when one was skipped or did
// not run, and failed when one failed.
//
//   node scripts/factory/proof.mjs [ref]   proves origin/main, or another commit, in
//                                          .factory/worktrees/main, into .factory/proof.json, which
//                                          the dashboard shows
//
// The gate calls the same functions for the requirements a job's branch touches.
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { filesOfProof, parseSpec } from "./check-specs.mjs";
import { config } from "./config.mjs";
import { Refused } from "./pipeline.mjs";
import { leaveOnSignals, servicesNeeded, startServices } from "./services.mjs";
import { FACTORY, main, REPO } from "./state.mjs";

export const PROOF = join(FACTORY, "proof.json");
const MAIN = join(FACTORY, "worktrees", "main");

/** Where a test lives, from the deepest layer to the widest: config().proof.layers. */
export const LAYERS = () => config().proof.layers;

export const layerOf = (path) =>
  LAYERS().find(([, , pattern]) => pattern.test(path))?.[0] ?? null;
const list = (text) =>
  (text ?? "")
    .split(";")
    .map((one) => one.trim())
    .filter(Boolean);

/** What one commit says: its files as `read` gives them, and the paths of its tests and specs. */
export function snapshot(cwd, ref) {
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  const paths = git("ls-tree", "-r", "--name-only", ref, "--", ...config().proof.roots, "docs", config().desires)
    .trim()
    .split("\n");
  const texts = new Map();
  const read = (path) => {
    if (!texts.has(path)) texts.set(path, git("show", `${ref}:${path}`));
    return texts.get(path);
  };
  return {
    commit: git("rev-parse", "--short", ref).trim(),
    read,
    tests: paths.filter((path) => config().tests.file.test(path)),
    specs: paths.filter(
      (path) => /^docs\/specs\/[^/]+\.md$/.test(path) && !path.endsWith("README.md"),
    ),
    desired: paths.filter(
      (path) => /^docs\/desired\/[^/]+\.md$/.test(path) && !path.endsWith("README.md"),
    ),
    ledgers: paths.filter((path) => /^docs\/desired\/sources\/[^/]+\.md$/.test(path)),
    desires: paths.filter(
      (path) =>
        path.startsWith(`${config().desires}/`) &&
        path.endsWith(".md") &&
        !path.endsWith("README.md") &&
        !path.slice(config().desires.length + 1).includes("/"),
    ),
  };
}

/** Every requirement of the specs, with what it cites and where each of its tests lives. */
export function requirementsOf({ read, tests, specs }) {
  return specs.flatMap((path) => {
    const item = basename(path, ".md");
    return parseSpec(read(path)).map(({ name, line, words, scenarios, ...fields }) => ({
      key: `${item}: ${name}`,
      item,
      name,
      path,
      line,
      sources: list(fields.Source),
      instead: fields["Instead of the source"] ?? null,
      scenarios: scenarios.length,
      // What a reviewer would see change, so a rewritten requirement counts as touched.
      text: JSON.stringify([words.trim(), fields, scenarios]),
      proofs: list(fields.Proofs).map((proof) => {
        const files = filesOfProof(proof, tests, read);
        return { proof, files, layer: files.map(layerOf).find(Boolean) ?? null };
      }),
    }));
  });
}

/**
 * The requirements a branch touches: new or rewritten in its specs, or proven by a test file it
 * changes; and those it removes.
 */
export function touchedBy(branch, before, changed) {
  const old = new Map(before.map((one) => [one.key, one]));
  const now = new Set(branch.map((one) => one.key));
  return {
    touched: branch.filter(
      (one) =>
        old.get(one.key)?.text !== one.text ||
        one.proofs.some(({ files }) => files.some((file) => changed.includes(file))),
    ),
    removed: before.filter((one) => !now.has(one.key)),
  };
}

// ---- Reading the runners' reports --------------------------------------------------------------

const OUTCOMES = { Passed: "passed", Failed: "failed", NotExecuted: "skipped" };

/** A TRX file's results, as { file: null, name, status }. */
export const fromTrx = (text) =>
  [...text.matchAll(/<UnitTestResult\b[^>]*>/g)].map(([tag]) => ({
    file: null,
    name: /testName="([^"]*)"/.exec(tag)?.[1].replaceAll("&quot;", '"').replaceAll("&amp;", "&"),
    status: OUTCOMES[/outcome="(\w+)"/.exec(tag)?.[1]] ?? "failed",
  }));

/** Vitest's JSON report, which is Jest's too. */
export const fromVitest = (report) =>
  report.testResults.flatMap(({ name: file, assertionResults }) =>
    assertionResults.map(({ title, fullName, status }) => ({
      file,
      names: [title, fullName],
      status: status === "passed" ? "passed" : status === "failed" ? "failed" : "skipped",
    })),
  );

/** Playwright's JSON report. */
export function fromPlaywright(report) {
  const found = [];
  const walk = (suite, path) => {
    for (const spec of suite.specs ?? []) {
      const names = [spec.title, [...path, spec.title].join(" › ")];
      for (const test of spec.tests) {
        const status =
          test.status === "expected" || test.status === "flaky"
            ? "passed"
            : test.status === "skipped"
              ? "skipped"
              : "failed";
        found.push({ file: spec.file ?? suite.file, names, status });
      }
    }
    for (const inner of suite.suites ?? []) walk(inner, inner.file ? path : [...path, inner.title]);
  };
  for (const suite of report.suites ?? []) walk(suite, []);
  return found;
}

/** A cited test's result among a run's: failed, skipped, passed, or "not run" when it is not there. */
export function resultOf(proof, records) {
  const [file, title] = proof.split(" › ");
  const mine = title
    ? records.filter(
        (one) =>
          one.file &&
          basename(one.file) === basename(file) &&
          one.names.some((name) => name === title || name?.endsWith(` ${title}`)),
      )
    : records.filter(
        (one) =>
          !one.file &&
          (one.name === proof ||
            one.name?.endsWith(`.${proof}`) ||
            one.name?.includes(`.${proof}(`)),
      );
  for (const status of ["failed", "skipped", "passed"]) {
    if (mine.some((one) => one.status === status)) return status;
  }
  return "not run";
}

/** A requirement's status from its tests' results. */
export function statusOf(results) {
  if (results.length === 0) return "not proven";
  if (results.includes("failed")) return "failed";
  return results.every((one) => one === "passed") ? "proven" : "not proven";
}

// ---- Running -----------------------------------------------------------------------------------

/**
 * The runs that cover these proofs: config().proof.runOf(file) places each cited test file in a run,
 * and files with the same key run together. A test that names no file, such as "Type.Method", runs by
 * that name.
 */
export function runsFor(requirements) {
  const runs = new Map();
  for (const { proofs } of requirements) {
    for (const { proof, files } of proofs) {
      for (const file of files) {
        const { key, kind, where, item } = config().proof.runOf(file);
        if (!runs.has(key)) runs.set(key, { kind, where, items: new Set() });
        // A runner that reads test names is given the proof; one that reads files, the file.
        runs.get(key).items.add(proof.includes(" › ") ? item : proof);
      }
    }
  }
  return [...runs.values()].map((one) => ({ ...one, items: [...one.items].sort() }));
}

/** The runners the factory knows: a command that writes `report`, and how to read the report. */
export const RUNNERS = {
  dotnet: {
    extension: "trx",
    command: (run, report) => [
      "dotnet",
      [
        ...["test", `${basename(run.where)}.csproj`, "--configuration", "Release"],
        ...["--filter", run.items.map((proof) => `FullyQualifiedName~${proof}`).join("|")],
        ...["--logger", `trx;LogFileName=${report}`],
      ],
      {},
    ],
    read: fromTrx,
  },
  vitest: {
    command: (run, report) => [
      "npx",
      ["vitest", "run", ...run.items, "--reporter=json", `--outputFile=${report}`],
      {},
    ],
    read: (text) => fromVitest(JSON.parse(text)),
  },
  jest: {
    command: (run, report) => [
      "npx",
      ["jest", ...run.items, "--json", `--outputFile=${report}`],
      {},
    ],
    read: (text) => fromVitest(JSON.parse(text)),
  },
  playwright: {
    command: (run, report) => [
      "npx",
      ["playwright", "test", ...run.items, "--reporter=json"],
      { PLAYWRIGHT_JSON_OUTPUT_NAME: report },
    ],
    read: (text) => fromPlaywright(JSON.parse(text)),
  },
};

const runnerOf = (kind) => {
  const runner = config().proof.runners?.[kind] ?? RUNNERS[kind];
  if (!runner) throw new Refused(`no runner "${kind}": add it to proof.runners in factory.config.mjs`);
  return runner;
};

function execute(run, index, cwd, folder, env) {
  const runner = runnerOf(run.kind);
  const report = join(folder, `proof-${index}.${runner.extension ?? "json"}`);
  rmSync(report, { force: true });
  const [command, args, extra = {}] = runner.command(run, report);
  const log = join(folder, `proof-${index}.log`);
  const { stdout = "", stderr = "" } = spawnSync(command, args, {
    cwd: join(cwd, run.where),
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, ...env, ...extra, CI: "1" },
  });
  writeFileSync(log, `$ ${command} ${args.join(" ")}\n\n${stdout}${stderr}`);
  if (!existsSync(report)) return [];
  try {
    return runner.read(readFileSync(report, "utf8"));
  } catch {
    return [];
  }
}

/** Runs the cited tests of these requirements in `cwd`, and answers each requirement's record. */
export function prove(requirements, { cwd, folder, env = {} }) {
  mkdirSync(folder, { recursive: true });
  const records = runsFor(requirements).flatMap((run, index) =>
    execute(run, index, cwd, folder, env),
  );
  return requirements.map(({ key, item, name, proofs }) => {
    const results = proofs.map(({ proof }) => resultOf(proof, records));
    return {
      key,
      item,
      name,
      status: statusOf(results),
      proofs: proofs.map(({ proof, layer }, index) => ({ proof, layer, result: results[index] })),
    };
  });
}

/** The last proof of main, or null. */
export function lastProof(path = PROOF) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

// ---- What the gate writes ----------------------------------------------------------------------

/** Where a requirement's tests live, as "API and database 6, Field app 1". */
export function layersOf(proofs) {
  const counts = new Map();
  for (const { layer } of proofs) counts.set(layer, (counts.get(layer) ?? 0) + 1);
  return LAYERS()
    .filter(([key]) => counts.has(key))
    .map(([key, label]) => `${label} ${counts.get(key)}`)
    .concat(counts.has(null) ? [`not found ${counts.get(null)}`] : [])
    .join(", ");
}

const skipped = ({ proofs }) => {
  const results = proofs.map(({ result }) => result).filter((one) => one !== "passed");
  return results.length === 0 ? "" : `: ${[...new Set(results)].join(", ")}`;
};

/** The section of checks.md on the requirements a branch touches, or null when it touches none. */
export function proofSection({ touched, removed, proved, main: before }) {
  if (touched.length + removed.length === 0) return null;
  const onMain = (key) => {
    const found = before?.requirements.find((one) => one.key === key);
    return found ? `${found.status} (${before.commit})` : "not described";
  };
  const lines = ["## Requirements this change touches"];
  if (touched.length > 0) {
    lines.push(
      "",
      "| Requirement | Its tests | On main | This branch |",
      "| --- | --- | --- | --- |",
      ...proved.map(
        (one) =>
          `| ${one.key} | ${layersOf(one.proofs) || "none"} | ${onMain(one.key)} | ${one.status === "proven" ? "proven" : `**${one.status}**${skipped(one)}`} |`,
      ),
    );
  }
  if (removed.length > 0)
    lines.push("", `Removed from the specs: ${removed.map((one) => one.key).join("; ")}.`);
  const short = proved.filter((one) => one.status !== "proven");
  if (short.length > 0)
    lines.push(
      "",
      `Not proven on this branch: ${short.map((one) => one.key).join("; ")}. The verifier hands over only when pr.md says why.`,
    );
  return lines.join("\n");
}

// ---- Proving main ------------------------------------------------------------------------------

/** The factory's own checkout of the commit to prove; nobody works in it. */
function checkOut(ref) {
  const git = (...args) => execFileSync("git", args, { cwd: REPO, encoding: "utf8" });
  git("fetch", "--quiet", "origin", "main");
  if (!existsSync(MAIN)) git("worktree", "add", "--detach", "--quiet", MAIN, ref);
  else execFileSync("git", ["checkout", "--detach", "--force", "--quiet", ref], { cwd: MAIN });
}

async function proveMain(ref = "origin/main") {
  leaveOnSignals();
  checkOut(ref);
  const now = snapshot(MAIN, "HEAD");
  const requirements = requirementsOf(now);
  const install = config().install;
  if (install) {
    const done = spawnSync("sh", ["-c", install], {
      cwd: MAIN,
      stdio: ["ignore", "ignore", "inherit"],
    });
    if (done.status !== 0) throw new Refused(`\`${install}\` failed in .factory/worktrees/main`);
  }
  const testFiles = requirements.flatMap(({ proofs }) => proofs.flatMap(({ files }) => files));
  let env = {};
  let services = false;
  if (servicesNeeded([], testFiles)) {
    try {
      env = startServices();
      services = true;
    } catch (error) {
      if (!(error instanceof Refused)) throw error;
      console.error(`${error.message}\nThe tests that need it will skip or fail.`);
    }
  }
  const folder = join(FACTORY, "proof");
  const proved = prove(requirements, { cwd: MAIN, folder, env });
  const record = {
    ref,
    commit: now.commit,
    at: new Date().toISOString(),
    services,
    requirements: proved,
  };
  writeFileSync(PROOF, `${JSON.stringify(record, null, 2)}\n`);
  for (const one of proved) console.log(`${one.status.padEnd(10)} ${one.key}`);
  console.log(`Wrote ${PROOF}, for ${now.commit}. The runners' logs are in ${folder}.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(([ref]) => proveMain(ref));
}
