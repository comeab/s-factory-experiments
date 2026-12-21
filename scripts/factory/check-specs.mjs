#!/usr/bin/env node
// Checks the specs of docs/specs: their shape, that the requirements, document headings and decisions
// they cite exist, and that the tests they name do. The rules are in docs/specs/README.md.
//
//   node scripts/factory/check-specs.mjs             every spec
//   node scripts/factory/check-specs.mjs --changed   the requirements whose tests this branch touches
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { DESIRED, desiredRequirements } from "./desired.mjs";
import { config } from "./config.mjs";
import { cited, headingsOfDocuments, registryOf } from "./sources.mjs";

const FIELD = /^(Source|Instead of the source|Proofs): (.+)$/;
const STEPS = ["GIVEN", "WHEN", "THEN"];
const list = (text) =>
  (text ?? "")
    .split(";")
    .map((one) => one.trim())
    .filter(Boolean);

/** The requirements of a spec, each with its fields, its words and its scenarios' steps. */
export function parseSpec(text) {
  const requirements = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const heading = /^(#+) (.+)$/.exec(line);
    const current = requirements.at(-1);
    if (heading?.[1] === "###") {
      const name = heading[2].replace(/^Requirement: /, "");
      const shaped = name !== heading[2];
      requirements.push({ name, shaped, line: index + 1, words: "", scenarios: [] });
    } else if (heading?.[1] === "####") {
      current?.scenarios.push({ name: heading[2].replace(/^Scenario: /, ""), steps: [] });
    } else if (current) {
      const field = FIELD.exec(line);
      const step = /^- \*\*(\S+)\*\* \S/.exec(line);
      if (field) current[field[1]] = field[2];
      else if (step) current.scenarios.at(-1)?.steps.push(step[1]);
      else if (current.scenarios.length === 0) current.words += line;
    }
  }
  return requirements;
}

/** Where a proof is: the tracked test files that hold it. `read` returns a file's text. */
export function filesOfProof(proof, files, read) {
  const [file, title] = proof.split(" › ");
  if (title) {
    const quoted = [title, title.replaceAll('"', '\\"'), title.replaceAll("'", "\\'")];
    return files
      .filter((path) => basename(path) === file || path.endsWith(`/${file}`))
      .filter((path) => quoted.some((one) => read(path).includes(one)));
  }
  const [, type, method] = /^(\w+)\.(\w+)$/.exec(proof) ?? [];
  if (!method) return [];
  return files
    .filter((path) => basename(path) === `${type}.cs`)
    .filter((path) => read(path).includes(` ${method}(`));
}

/** What is wrong with a spec, as lines to print. */
export function problems(path, text, { headings, ids, files, read, formal = [] }) {
  const found = [];
  const requirements = parseSpec(text);
  if (!ids.includes(basename(path, ".md")))
    found.push(`${path}: the registry has no item with this name`);
  if (requirements.length === 0) found.push(`${path}: it has no "### Requirement: "`);
  const names = new Set();
  for (const { name, shaped, line, words, scenarios, ...fields } of requirements) {
    const say = (what) => found.push(`${path}:${line}: «${name}» ${what}`);
    if (!shaped) say('must open with "### Requirement: "');
    if (names.has(name)) say("is there twice");
    names.add(name);
    if (!words.trim()) say("does not say what the system does");
    const sources = list(fields.Source);
    if (sources.length === 0) say("has no Source");
    for (const source of sources) {
      if (/^[A-Z]{2,4}-\d{3}$/.test(source)) {
        if (!formal.includes(source))
          say(`cites a requirement of docs/desired that is not there: ${source}`);
      } else if (!/^#\d+$/.test(source) && cited(headings, source).length === 0)
        say(`cites what is neither a heading of the documents nor a decision: ${source}`);
    }
    const proofs = list(fields.Proofs);
    if (proofs.length === 0) say("has no Proofs");
    for (const proof of proofs) {
      if (filesOfProof(proof, files, read).length === 0) say(`names a test that is gone: ${proof}`);
    }
    if (scenarios.length === 0) say("has no #### Scenario");
    for (const scenario of scenarios) {
      if (STEPS.some((step) => !scenario.steps.includes(step)))
        say(`needs ${STEPS.join(", ")} in the scenario «${scenario.name}»`);
    }
  }
  return found;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const git = (...args) =>
    execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
      .trim()
      .split("\n");
  // With the files not committed yet, as the check also runs before a commit.
  const files = git(
    "ls-files",
    "--cached",
    "--others",
    "--exclude-standard",
    "--",
    ...config().proof.roots,
  ).filter((path) => config().tests.file.test(path));
  const texts = new Map();
  const read = (path) => {
    if (!texts.has(path)) texts.set(path, readFileSync(path, "utf8"));
    return texts.get(path);
  };
  const specs = readdirSync("docs/specs")
    .filter((name) => name.endsWith(".md") && name !== "README.md")
    .map((name) => `docs/specs/${name}`);

  if (process.argv[2] === "--changed") {
    const changed = new Set(git("diff", "--name-only", "origin/main...HEAD"));
    for (const path of specs) {
      for (const { name, line, Proofs } of parseSpec(read(path))) {
        const touched = new Set(
          list(Proofs)
            .flatMap((proof) => filesOfProof(proof, files, read))
            .filter((file) => changed.has(file)),
        );
        if (touched.size > 0)
          console.log(
            `${path}:${line}: «${name}», by ${[...touched].map((one) => basename(one)).join(", ")}`,
          );
      }
    }
  } else {
    const around = {
      headings: headingsOfDocuments(read),
      ids: registryOf(read).map((item) => item.id),
      files,
      read,
      formal: desiredRequirements(
        read,
        (existsSync(DESIRED) ? readdirSync(DESIRED) : [])
          .filter((name) => name.endsWith(".md") && name !== "README.md")
          .map((name) => `${DESIRED}/${name}`),
      ).map((one) => one.id),
    };
    const found = specs.flatMap((path) => problems(path, read(path), around));
    for (const line of found) console.error(line);
    console.log(`${specs.length} specs, ${found.length} problems`);
    process.exitCode = found.length > 0 ? 1 : 0;
  }
}
