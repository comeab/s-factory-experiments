#!/usr/bin/env node
// What the project knows about itself, kept in its repository, which the agents read and the gate holds
// a branch to. `knowledge` in factory.config.mjs gives each a path, agreed with the developer when the
// factory is adopted (BOOTSTRAP.md); a project without one simply has none.
//
// - adrs: a folder of architecture decision records, one Markdown file each, with a Status line.
//   Accepted ones hold like the rules; a job adds one only through a design the developer approved.
// - glossary: the product's terms, what each means and what the code calls it.
// - boundaries: which files may not import which, as a Markdown table. The gate fails a new import
//   that breaks one.
// - lessons: what the analyst learned from each job, and what the developer decided about it.
//
//   node scripts/factory/knowledge.mjs                         what the project keeps, and where
//   node scripts/factory/knowledge.mjs adrs [--all]            the accepted decisions (every one with --all)
//   node scripts/factory/knowledge.mjs adr-file "<title>"      the path of the next decision record
//   node scripts/factory/knowledge.mjs imports [<checkout>]    new imports of a branch that break a boundary
//   node scripts/factory/knowledge.mjs lessons                 lessons waiting for the developer, and the log
//   node scripts/factory/knowledge.mjs lesson <issue>.<n> accept | same | reject "<why>"
//   node scripts/factory/knowledge.mjs lesson L-<n> applied | reject "<why>"
//
// Only `lesson` writes, and only the lessons file of the main checkout, for the developer to commit.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { importsIn, resolveImport } from "./design.mjs";

/** The project's paths, each null when it keeps none. */
export const knowledge = () => ({ adrs: null, glossary: null, boundaries: null, lessons: null, ...config().knowledge });

const cellsOf = (line) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split(/(?<!\\)\|/)
    .map((cell) => cell.trim());

// ---- Architecture decision records -------------------------------------------------------------

const STATUSES = ["Proposed", "Accepted", "Deprecated", "Superseded", "Rejected"];
const STATUS_LINE = /^\W*Status\W*:?\W*(\w+)/im;

/** A decision record: its number, title and status, and the issues and records it cites. */
export function parseAdr(path, text) {
  const title = /^#\s+(.+)$/m.exec(text)?.[1].replace(/^(?:ADR[-\s]?)?\d+[.:]?\s*/i, "").trim() ?? path;
  // "Status: Accepted", or a ## Status section whose first word says it.
  const said = STATUS_LINE.exec(text)?.[1] ?? /^##\s+Status\s*\n+\W*(\w+)/im.exec(text)?.[1] ?? "";
  const status = STATUSES.find((one) => one.toLowerCase() === said.toLowerCase()) ?? "Proposed";
  const number = Number(/(?:^|\/)(\d+)[^/]*$/.exec(path)?.[1] ?? Number.NaN);
  return {
    path,
    number: Number.isNaN(number) ? null : number,
    title,
    status,
    issues: [...new Set([...text.matchAll(/(?<![\w/&])#(\d+)\b/g)].map(([, n]) => Number(n)))],
    supersededBy: /Superseded by\W*(?:ADR[-\s]?)?(\d+)/i.exec(text)?.[1] ?? null,
  };
}

/** The records of the folder, in their order. `files` are paths from the root, `read(path)` a text. */
export function adrsIn(files, read, folder = knowledge().adrs) {
  if (!folder) return [];
  const prefix = `${folder.replace(/\/+$/, "")}/`;
  return files
    .filter((path) => path.startsWith(prefix) && path.endsWith(".md") && !/(?:^|\/)(?:README|index|template)[^/]*\.md$/i.test(path))
    .map((path) => parseAdr(path, read(path) ?? ""))
    .sort((a, b) => (a.number ?? 1e9) - (b.number ?? 1e9) || a.path.localeCompare(b.path));
}

const slug = (title) =>
  title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .split(/[\s_-]+/)
    .slice(0, 8)
    .join("-");

/** The next record's path, numbered as the folder numbers them: 0007-saved-carts.md. */
export function nextAdr(adrs, title, folder = knowledge().adrs) {
  const numbers = adrs.map((one) => one.number).filter((n) => n !== null);
  const width = Math.max(4, ...adrs.map((one) => /(\d+)[^/]*$/.exec(one.path)?.[1].length ?? 0));
  const next = String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(width, "0");
  return `${folder.replace(/\/+$/, "")}/${next}-${slug(title) || "decision"}.md`;
}

/**
 * The records a branch rewrites: a removed one, or one whose lines changed besides its status. A
 * record that a new one supersedes may say so; what it decided stays as it was decided.
 * `changes` is [{ status, path }]; `linesOf(path)` the lines the branch adds and removes in it.
 */
export function rewrittenAdrs(changes, linesOf, folder = knowledge().adrs) {
  if (!folder) return [];
  const prefix = `${folder.replace(/\/+$/, "")}/`;
  return changes
    .filter(({ path, status }) => path.startsWith(prefix) && path.endsWith(".md") && status !== "A")
    .filter(({ path, status }) =>
      status === "D" ||
      linesOf(path).some((line) => line.trim() && !/^\W*(?:Status|Superseded by|Date)\b/i.test(line.trim())),
    )
    .map(({ path }) => path);
}

// ---- Boundaries --------------------------------------------------------------------------------

/** A glob as a pattern: ** any folders, * within one, ? one character. */
export function globToRegExp(glob) {
  let out = "";
  for (let index = 0; index < glob.length; index += 1) {
    const char = glob[index];
    if (char === "*" && glob[index + 1] === "*") {
      const slash = glob[index + 2] === "/";
      out += slash ? "(?:.*/)?" : ".*";
      index += slash ? 2 : 1;
    } else if (char === "*") out += "[^/]*";
    else if (char === "?") out += "[^/]";
    else out += char.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp(`^${out}$`);
}

/** The globs of a cell: in backticks, or separated by commas. `!` before one leaves those files out. */
const globsIn = (cell) => {
  const ticked = [...cell.matchAll(/`([^`]+)`/g)].map(([, glob]) => glob.trim());
  return (ticked.length ? ticked : cell.split(",")).map((glob) => glob.trim()).filter(Boolean);
};

/**
 * The rules of the boundaries file: a Markdown table whose first two columns are the files and what
 * they may not import, and whose third, when there is one, says why.
 *
 *   | Files | May not import | Why |
 *   | --- | --- | --- |
 *   | `web/**` | `api/**` | the web app reaches the API over HTTP alone |
 *   | `!src/pay/**` | `stripe` | payments go through src/pay |
 */
export function parseBoundaries(text) {
  const rules = [];
  for (const [index, line] of (text ?? "").split(/\r?\n/).entries()) {
    if (!line.trim().startsWith("|")) continue;
    const [files = "", forbidden = "", why = ""] = cellsOf(line);
    if (/^:?-{3,}/.test(files) || /^files$/i.test(files.replace(/\W/g, "")) || !files || !forbidden) continue;
    const from = globsIn(files);
    rules.push({
      line: index + 1,
      files: from,
      only: from.filter((glob) => !glob.startsWith("!")).map(globToRegExp),
      except: from.filter((glob) => glob.startsWith("!")).map((glob) => globToRegExp(glob.slice(1))),
      forbidden: globsIn(forbidden),
      targets: globsIn(forbidden).map(globToRegExp),
      why: why.replace(/`/g, ""),
    });
  }
  return rules;
}

/** The package a bare import names: lodash for lodash/fp, @scope/name for @scope/name/sub. */
const packageOf = (specifier) =>
  specifier.startsWith("@") ? specifier.split("/").slice(0, 2).join("/") : specifier.split("/")[0];

/** The rule an import breaks, or null. `target` is the file it resolves to, or null for a package. */
export function ruleBroken(rules, file, specifier, target) {
  for (const rule of rules) {
    const covers = (rule.only.length === 0 || rule.only.some((re) => re.test(file))) && !rule.except.some((re) => re.test(file));
    if (!covers) continue;
    const names = target ? [target] : specifier.startsWith(".") ? [] : [specifier, packageOf(specifier)];
    if (names.some((name) => rule.targets.some((re) => re.test(name)))) return rule;
  }
  return null;
}

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;

/**
 * The imports a branch adds that break a boundary: only in the files it adds or changes, and only
 * those the file did not have before, so a branch answers for its own. Imports are read in JavaScript
 * and TypeScript; a path alias, such as @/lib, is not followed.
 * `changes` is [{ status, path }]; `read(path)` the file on the branch, `before(path)` on main.
 */
export function brokenImports(changes, { files, read, before = () => null, rules, ignore = () => false }) {
  if (rules.length === 0) return [];
  const broken = [];
  for (const { status, path } of changes) {
    if (status === "D" || !CODE.test(path) || ignore(path)) continue;
    const text = read(path) ?? "";
    const had = new Set(importsIn(before(path) ?? ""));
    const lines = text.split("\n");
    for (const specifier of new Set(importsIn(text))) {
      if (had.has(specifier)) continue;
      const target = resolveImport(path, specifier, files);
      const rule = ruleBroken(rules, path, specifier, target);
      if (!rule) continue;
      const at = lines.findIndex((line) => line.includes(`'${specifier}'`) || line.includes(`"${specifier}"`));
      broken.push({ file: path, line: at + 1, specifier, target, rule });
    }
  }
  return broken;
}

/** A broken import as one line of a report. */
export const brokenLine = ({ file, line, specifier, target, rule }, where = knowledge().boundaries) =>
  `\`${file}:${line}\` imports \`${target ?? specifier}\`: \`${rule.files.join("`, `")}\` may not import \`${rule.forbidden.join("`, `")}\`${rule.why ? `, as ${rule.why}` : ""} (${where}:${rule.line})`;

// ---- Lessons -----------------------------------------------------------------------------------

const LESSON_HEAD = /^## (L-\d+) (.+)$/;
const firstSentence = (text) => {
  const plain = text.replace(/[`*_]/g, "").replace(/\s+/g, " ").trim();
  const cut = /^(.{12,}?[.;:])(?:\s|$)/.exec(plain)?.[1] ?? plain;
  return (cut.length > 90 ? `${cut.slice(0, 89).trimEnd()}…` : cut).replace(/[.;:]$/, "");
};

/** The numbered lessons of an analyst's performance.md, each with the logged one it repeats. */
export function lessonsOf(performance) {
  const lines = (performance ?? "").split(/\r?\n/);
  const start = lines.findIndex((line) => /^##\s+Lessons\s*$/.test(line));
  if (start < 0) return [];
  const items = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith("## ")) break;
    const begins = /^(\d+)\.\s+(.*)$/.exec(line);
    if (begins) items.push({ n: Number(begins[1]), lines: [begins[2]] });
    else if (items.length && (line.trim() === "" || /^\s/.test(line))) items.at(-1).lines.push(line.trim());
  }
  return items.map(({ n, lines: body }) => {
    const text = body.join("\n").trim();
    return { n, text, title: firstSentence(text), same: /\bSame as (L-\d+)\b/.exec(text)?.[1] ?? null };
  });
}

/** The entries of the lessons log. */
export function parseLessons(text) {
  const entries = [];
  for (const line of (text ?? "").split(/\r?\n/)) {
    const head = LESSON_HEAD.exec(line);
    if (head) {
      entries.push({ id: head[1], title: head[2], status: "accepted", from: [], why: null, body: [] });
      continue;
    }
    const entry = entries.at(-1);
    if (!entry) continue;
    const field = /^(Status|From|Why): *(.*)$/.exec(line);
    if (field && entry.body.every((one) => one === "")) {
      if (field[1] === "Status") entry.status = field[2].trim().toLowerCase();
      if (field[1] === "From") entry.from = field[2].split(",").map((one) => one.trim()).filter(Boolean);
      if (field[1] === "Why") entry.why = field[2].trim();
    } else entry.body.push(line);
  }
  return entries.map((entry) => ({ ...entry, body: entry.body.join("\n").trim() }));
}

const LOG_HEADER = `# Lessons for the factory

What the analyst learned from each job, and what the developer decided: \`accepted\` is to be made a
change of the factory, \`applied\` is made, and \`rejected\` says why not, so that it is not proposed
again. \`From\` names the jobs that showed it. Written by \`node scripts/factory/knowledge.mjs lesson\`.
`;

const entryText = ({ id, title, status, from, why, body }) =>
  [`## ${id} ${title}`, "", `Status: ${status}`, `From: ${from.join(", ")}`, ...(why ? [`Why: ${why}`] : []), "", body]
    .join("\n")
    .trimEnd();

/** The log written back, entries in their order. */
export const lessonsText = (entries) => `${[LOG_HEADER.trimEnd(), ...entries.map(entryText)].join("\n\n")}\n`;

/** The key of a job's lesson, as the log's From names it. */
export const lessonKey = (issue, n) => `#${issue} lesson ${n}`;

/**
 * The log, with the developer's decision on a job's lesson: `accept` logs it as a lesson to make,
 * `same` adds the job to the lesson it repeats, `reject` logs it with why not.
 */
export function decideLesson(text, { issue, lesson }, decision, why = null) {
  const entries = parseLessons(text);
  const key = lessonKey(issue, lesson.n);
  if (entries.some((entry) => entry.from.includes(key))) throw new Error(`${key} is decided already`);
  if (decision === "same") {
    const same = entries.find((entry) => entry.id === lesson.same);
    if (!same) throw new Error(`${key} names no lesson of the log as the one it repeats`);
    same.from.push(key);
    return lessonsText(entries);
  }
  if (decision === "reject" && !why) throw new Error("say why it is rejected, so it is not proposed again");
  const next = Math.max(0, ...entries.map((entry) => Number(entry.id.slice(2)))) + 1;
  entries.push({
    id: `L-${String(next).padStart(3, "0")}`,
    title: lesson.title,
    status: decision === "reject" ? "rejected" : "accepted",
    from: [key],
    why: decision === "reject" ? why : null,
    body: lesson.text,
  });
  return lessonsText(entries);
}

/** The log, with a logged lesson marked applied, or rejected after all. */
export function markLesson(text, id, status, why = null) {
  const entries = parseLessons(text);
  const entry = entries.find((one) => one.id === id);
  if (!entry) throw new Error(`the log has no ${id}`);
  if (status === "reject" && !why) throw new Error("say why it is rejected, so it is not proposed again");
  entry.status = status === "reject" ? "rejected" : "applied";
  entry.why = status === "reject" ? why : entry.why;
  return lessonsText(entries);
}

/** The lessons of the jobs that the log does not decide yet. `jobs` is [{ issue, performance }]. */
export function pendingLessons(jobs, text) {
  const decided = new Set(parseLessons(text).flatMap((entry) => entry.from));
  return jobs.flatMap(({ issue, title, performance }) =>
    lessonsOf(performance)
      .filter((lesson) => !decided.has(lessonKey(issue, lesson.n)))
      .map((lesson) => ({ issue, title, lesson })),
  );
}

// ---- Reading a checkout ------------------------------------------------------------------------

/**
 * What a checkout keeps, for the agents and the gate. `dir` is the checkout; `ref` reads a commit
 * instead of the files on disk.
 */
export async function checkoutOf(dir) {
  const { git } = await import("./state.mjs");
  const root = git(dir, "rev-parse", "--show-toplevel");
  const files = new Set(git(root, "ls-files").split("\n").filter(Boolean));
  const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : null);
  return { root, files, read, git: (...args) => git(root, ...args) };
}

/** The changes of a branch against main, as [{ status, path }]. */
export const changesOf = (gitIn, base = "origin/main") =>
  gitIn("diff", "--no-renames", "--name-status", `${base}...HEAD`)
    .split("\n")
    .filter(Boolean)
    .map((line) => {
      const [status, path] = line.split("\t");
      return { status: status[0], path };
    });

/** What main has of a file, or null. */
export const atMain = (gitIn, base = "origin/main") => (path) => {
  try {
    return gitIn("show", `${base}:${path}`);
  } catch {
    return null;
  }
};

/** The imports a checkout's branch adds that break the boundaries, and the file that holds them. */
export async function brokenIn(dir) {
  const { boundaries } = knowledge();
  if (!boundaries) return [];
  const { files, read, git: gitIn } = await checkoutOf(dir);
  const rules = parseBoundaries(read(boundaries));
  return brokenImports(changesOf(gitIn), {
    files,
    read,
    before: atMain(gitIn),
    rules,
    ignore: (path) => config().tests.file.test(path),
  });
}

// ---- The command -------------------------------------------------------------------------------

function summary(where, { files, read }) {
  const { adrs, glossary, boundaries, lessons } = knowledge();
  const has = (path) => path && (files.has(path) || existsSync(join(where, path)));
  const count = (text, pattern) => (text?.match(pattern) ?? []).length;
  const many = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const records = adrsIn([...files], read);
  return [
    `adrs        ${adrs ? `${adrs}/: ${records.filter((one) => one.status === "Accepted").length} accepted of ${records.length}` : "none: the project keeps no architecture decision records"}`,
    `glossary    ${glossary ? `${glossary}${has(glossary) ? `: ${many(Math.max(0, count(read(glossary), /^\|(?!\s*:?-)/gm) - 1), "term")}` : ": not written yet"}` : "none"}`,
    `boundaries  ${boundaries ? `${boundaries}${has(boundaries) ? `: ${many(parseBoundaries(read(boundaries)).length, "rule")}` : ": not written yet"}` : "none: the gate holds imports to no rule"}`,
    `lessons     ${lessons ? `${lessons}${has(lessons) ? `: ${parseLessons(read(lessons)).length} logged` : ": none logged yet"}` : "none"}`,
  ].join("\n");
}

async function command([name, ...rest]) {
  const { Refused } = await import("./pipeline.mjs");
  const here = await checkoutOf(process.cwd());
  const { adrs, lessons } = knowledge();
  switch (name) {
    case undefined:
      return console.log(summary(here.root, here));
    case "adrs": {
      if (!adrs) return console.log("The project keeps no architecture decision records.");
      const all = adrsIn([...here.files], here.read).filter((one) => rest.includes("--all") || one.status === "Accepted");
      return console.log(all.map((one) => `${one.status.padEnd(10)} ${one.path}  ${one.title}`).join("\n") || "None yet.");
    }
    case "adr-file": {
      if (!adrs) throw new Refused("knowledge.adrs is not set in factory.config.mjs");
      if (!rest[0]) throw new Refused('use: knowledge.mjs adr-file "<title>"');
      return console.log(nextAdr(adrsIn([...here.files], here.read), rest[0]));
    }
    case "imports": {
      const broken = await brokenIn(rest[0] ?? process.cwd());
      for (const one of broken) console.log(brokenLine(one));
      if (broken.length === 0) console.log("No new import breaks a boundary.");
      process.exitCode = broken.length ? 1 : 0;
      return undefined;
    }
    case "lessons":
    case "lesson": {
      if (!lessons) throw new Refused("knowledge.lessons is not set in factory.config.mjs");
      const { pendingIn, decideIn } = await import("./lessons.mjs");
      if (name === "lessons") {
        const { pending, entries } = pendingIn();
        console.log(
          [
            pending.length ? "Waiting for you:" : "No lesson waits for you.",
            ...pending.map(({ issue, lesson }) => `  ${issue}.${lesson.n}  ${lesson.title}${lesson.same ? ` (same as ${lesson.same})` : ""}`),
            "",
            `${lessons}:`,
            ...entries.map((entry) => `  ${entry.id}  ${entry.status.padEnd(8)} ${entry.title}  (${entry.from.length} job${entry.from.length === 1 ? "" : "s"})`),
          ].join("\n"),
        );
        return undefined;
      }
      const [which, decision, why] = rest;
      return console.log(decideIn(which, decision, why));
    }
    default:
      throw new Refused(`no such command: ${name}`);
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const { main } = await import("./state.mjs");
  main(command);
}
