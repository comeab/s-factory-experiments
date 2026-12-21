#!/usr/bin/env node
// Whether a work issue still says what is to be built. Its text was right the day it was written;
// since then decisions close, other work merges, and what it describes moves. This finds what moved,
// so that a person corrects the text, or confirms it, before anyone builds from it.
//
//   node scripts/factory/issue-freshness.mjs <issue>             what moved, opening with FRESH or CHECK
//   node scripts/factory/issue-freshness.mjs --ready             every issue labelled ready
//   node scripts/factory/issue-freshness.mjs --confirm <issue> [file]
//                                        "I read it and it holds": stamps it, with the corrected
//                                        text in the file when there is one
//   node scripts/factory/issue-freshness.mjs --mark              labels the ready ones to check, and says why
//
// Reads GitHub and the fetched origin/main. Only --confirm and --mark write, and only to the issue.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { adrsIn } from "./knowledge.mjs";
import {
  cited,
  decisionLogOf,
  headingsOfDocuments,
  issuesIn,
  parseRegistry,
  registryOf,
  rowsAbout,
} from "./sources.mjs";

/** The label that says an issue's text may be out of date, and the one planning gives a ready one. */
const LABEL = () => config().labels.needsRefresh;
const READY = () => config().labels.ready;
const FIELDS = () => config().issueFields;
const MARK = "<!-- issue-freshness -->";
const REGISTRY = () => config().registry.path;
const SPECS = "docs/specs/";
// A sprint. An issue written in planning is taken at its word for as long.
const DAYS = 14;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const STAMP = /^Checked on (\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}) UTC, ([0-9a-f]{7,40})\.$/m;

/** The line that says the issue was read against a commit of main, by a person or by the factory. */
export const stamp = (date, commit) =>
  `Checked on ${date.toISOString().slice(0, 16).replace("T", " ")} UTC, ${commit}.`;

export function confirmed(body, date, commit) {
  const line = stamp(date, commit);
  return STAMP.test(body) ? body.replace(STAMP, line) : `${body.trimEnd()}\n\n---\n\n${line}\n`;
}

/** What an issue is compared from: the day it was confirmed, or its text last changed. */
export function baseline(issue) {
  const [, date, time] = STAMP.exec(issue.body) ?? [];
  if (date) return { at: `${date}T${time}:59Z`, confirmed: true };
  return { at: issue.lastEditedAt ?? issue.createdAt, confirmed: false };
}

/** A field of the work issue form, as the text under its heading. */
export function field(body, name) {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((line) => /^#+ /.test(line) && line.replace(/^#+ /, "") === name);
  if (start < 0) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^#{1,3} /.test(line));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n").trim();
}

const FILE = /[\w@./-]*\w\.(?:cs|csproj|tsx?|mts|mjs|jsx?|json|md|ya?ml|sql|css|sh|ps1)\b/g;
export const filesIn = (body) => [...new Set(body.match(FILE) ?? [])];

/**
 * What moved since the issue was last known to be right. `stale` is what can make its text wrong, and
 * asks for a person; `moved` is what a reader should know, such as a dependency that is now done.
 */
export function freshness(issue, { now, issues, records, files, changed, rewritten, decisions = [] }) {
  const { at, confirmed: read } = baseline(issue);
  const built = [];
  const stale = [];
  const moved = [];
  const since = (date) => date && date > at;

  if (issue.state !== "OPEN") stale.push("the issue is closed");

  // Who edits an issue often says so in a comment a moment later.
  const told = new Date(Date.parse(at) + HOUR).toISOString();
  for (const one of issue.comments) {
    // This check's comments, and the factory's, open with a mark.
    if (one.bot || one.body.startsWith("<!--") || one.createdAt <= told) continue;
    // Without the @: the report is posted, and names nobody who should be notified.
    const words = one.body.replace(/[*_>`@]|#+ /g, "").trim();
    stale.push(
      `${one.author} commented on ${one.createdAt.slice(0, 10)}, and the text was not changed since: «${words.split("\n", 1)[0].slice(0, 140)}» ${one.url}`,
    );
  }

  const named = new Set(issuesIn(issue.body));
  for (const number of named) {
    const other = issues.get(number);
    if (number === issue.number || !other) continue;
    const tell = `#${number} ${other.title}`;
    const dropped = other.reason === "NOT_PLANNED" || other.reason === "DUPLICATE";
    // An edit made after the other was dropped may have missed it. Only a confirmation saw it.
    if (dropped && (!read || since(other.closedAt)))
      stale.push(`it refers to an issue that was dropped: ${tell}`);
    if (dropped || !since(other.closedAt)) continue;
    if (other.kind === "pull request") moved.push(`merged since: ${tell}`);
    else if (other.labels.includes(config().labels.decision)) stale.push(`a decision it cites closed: ${tell}`);
    else moved.push(`done since: ${tell}`);
  }

  // A decision on the same text of a document, or the same part, that the issue does not know about.
  for (const { number, why, loose } of records) {
    const other = issues.get(number);
    if (named.has(number) || !other?.labels.includes(config().labels.decision) || !since(other.closedAt))
      continue;
    const tell = `${why}: #${number} ${other.title}`;
    if (loose) moved.push(`decided since, in ${tell}`);
    else stale.push(`a decision it does not mention closed, on ${tell}`);
  }

  // An architecture decision accepted since: one that names the issue may change how it is built.
  for (const record of decisions) {
    if (record.status !== "Accepted" || !since(record.at)) continue;
    const tell = `${record.title} (${record.path})`;
    if (record.issues.includes(issue.number)) stale.push(`an architecture decision that names it was accepted since: ${tell}`);
    else moved.push(`an architecture decision was accepted since: ${tell}`);
  }

  stale.push(...(rewritten?.stale ?? []));
  moved.push(...(rewritten?.moved ?? []));

  for (const pull of issue.pulls) {
    if (!since(pull.mergedAt)) continue;
    const tell = `#${pull.number} ${pull.title}`;
    if (issuesIn(pull.title).includes(issue.number)) built.push(`it may be built already: ${tell}`);
    else if (!named.has(pull.number)) moved.push(`merged since, and mentions it: ${tell}`);
  }

  for (const name of filesIn(issue.body)) {
    const found = files.filter(
      (path) => path === name || path.endsWith(`/${name.replace(/^\/+/, "")}`),
    );
    if (found.length === 0) moved.push(`no file has this name on main: ${name}`);
    else if (found.length <= 3 && changed(found, at) > 0)
      moved.push(`changed since, so what it says of the code may not hold: ${name}`);
  }

  stale.unshift(...built);
  const days = Math.floor((now - Date.parse(at)) / DAY);
  // Age alone is no evidence: it asks for a look at an issue about to be built, and no more.
  const aged = stale.length === 0 && days > DAYS;
  if (aged)
    stale.push(`nobody has ${read ? "confirmed" : "changed or confirmed"} it for ${days} days`);
  return { fresh: stale.length === 0, aged, at, days, stale, moved };
}

/** The decisions recorded for what an issue cites: its sections of the documents and its part of the registry. */
export function recordsFor(body, { headings, rows, items }) {
  const records = new Map();
  const note = (numbers, why, loose = false) => {
    for (const number of numbers) {
      // A chapter, or a mention in passing, says less than the section or the part itself.
      if (!records.has(number) || (records.get(number).loose && !loose))
        records.set(number, { number, why, loose });
    }
  };
  for (const line of field(body, FIELDS().sources).split(/[\r\n;]+/)) {
    const citation = line.replace(/^[-*\s]+/, "").replace(/\s*\(l\..*$/, "");
    if (!citation.includes(" > ")) continue;
    for (const heading of cited(headings, citation)) {
      const about = rowsAbout(headings, heading, rows);
      note(
        about.flatMap((row) => row.issues.slice(0, 1)),
        `«${heading.path.slice(1).join(" > ")}»`,
        headings.some((other) => other.line > heading.line && other.line <= heading.end),
      );
    }
  }
  // A decision recorded beside one the issue cites may have changed it.
  const named = issuesIn(body);
  for (const row of rows) {
    const known = row.issues.find((number) => named.includes(number));
    if (known) note(row.issues, `an answer that also cites #${known}`, true);
  }
  const ids = field(body, FIELDS().item);
  const names = field(body, FIELDS().part);
  for (const item of items.filter((one) => ids.includes(one.id))) {
    for (const part of item.parts.filter((one) => names.includes(one.name))) {
      note(part.decisions, `«${part.name}»`);
    }
  }
  return [...records.values()];
}

/** A spec's requirements by name, each as its words without the tests, which move without it changing. */
function requirementsOf(text) {
  const [, ...parts] = (text ?? "").split(/^### Requirement: /m);
  return new Map(
    parts.map((part) => [
      part.split("\n", 1)[0].trim(),
      part
        .replace(/^Proofs: .*$/m, "")
        .replace(/\s+/g, " ")
        .trim(),
    ]),
  );
}

const scopeOf = ({ scope }) => scope;

const sourcesOf = (requirement) =>
  /Source: (.*?)(?= Instead of the source: | #### |$)/.exec(requirement)?.[1] ?? "";

/**
 * What the registry and the specs say now, and did not when the issue was last known to be right.
 * `before` and `after` are { items, specs }, with each spec by the id of its item.
 */
export function rewrittenFor({ number, body }, before, after) {
  const stale = [];
  const moved = [];
  const ids = field(body, FIELDS().item);
  const names = field(body, FIELDS().part);
  const cites = field(body, FIELDS().sources);
  for (const item of after.items.filter((one) =>
    new RegExp(`(?<![\\w-])${one.id}(?![\\w-])`).test(ids),
  )) {
    const old = before.items.find((one) => one.id === item.id);
    if (old && scopeOf(old) !== scopeOf(item))
      stale.push(`the registry moved \`${item.id}\` from \`${old.scope}\` to \`${item.scope}\``);
    for (const part of old?.parts.filter((one) => names.includes(one.name)) ?? []) {
      const now = item.parts.find((one) => one.name === part.name);
      if (!now) stale.push(`the registry no longer has the part «${part.name}»`);
      else if (now.state !== part.state)
        stale.push(`the registry moved «${part.name}» from \`${part.state}\` to \`${now.state}\``);
      else if (now.assumption !== part.assumption)
        stale.push(`the registry changed the assumption of «${part.name}»`);
    }
    const [then, today] = [before, after].map(({ specs }) => requirementsOf(specs.get(item.id)));
    // A spec written for the first time says what was there already.
    if (then.size === 0) continue;
    for (const name of new Set([...then.keys(), ...today.keys()])) {
      if (then.get(name) === today.get(name)) continue;
      const verb = !then.has(name) ? "gained" : today.has(name) ? "rewrote" : "lost";
      const tell = `the spec of \`${item.id}\` ${verb} «${name}»`;
      const sources = sourcesOf(today.get(name) ?? then.get(name)).split(";");
      const about = sources.some(
        (one) =>
          issuesIn(one).includes(number) || (one.includes(" > ") && cites.includes(one.trim())),
      );
      (about ? stale : moved).push(tell);
    }
  }
  return { stale, moved };
}

export function report(issue, { fresh, at, stale, moved }) {
  const list = (lines) => lines.map((line) => `- ${line}`).join("\n");
  return [
    `FRESHNESS: ${fresh ? "FRESH" : "CHECK"}\nISSUE: #${issue.number} ${issue.title}\nSINCE: ${at.slice(0, 10)}`,
    stale.length > 0 && `## Can make the text wrong\n\n${list(stale)}`,
    moved.length > 0 && `## Also moved\n\n${list(moved)}`,
  ]
    .filter(Boolean)
    .join("\n\n")
    .concat("\n");
}

const run = (command, args, input) =>
  execFileSync(command, args, {
    encoding: "utf8",
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: [input === undefined ? "ignore" : "pipe", "pipe", "inherit"],
  }).trim();
const git = (...args) => run("git", args);

/** Runs one GraphQL query over many numbers, a page at a time. */
function ask(numbers, name, fields) {
  const [owner, repo] = repository().split("/");
  const found = new Map();
  for (let at = 0; at < numbers.length; at += 50) {
    const parts = numbers.slice(at, at + 50).map((n) => `n${n}:${name}(number:${n}){${fields}}`);
    const query = `query{repository(owner:"${owner}",name:"${repo}"){${parts.join(" ")}}}`;
    // A number that no longer exists answers null and an error, with the rest of the page.
    let text;
    try {
      text = execFileSync("gh", ["api", "graphql", "-f", `query=${query}`], {
        encoding: "utf8",
        maxBuffer: 64 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      if (!error.stdout?.startsWith('{"data"')) throw error;
      text = error.stdout;
    }
    for (const value of Object.values(JSON.parse(text).data.repository)) {
      if (value) found.set(value.number, value);
    }
  }
  return found;
}

let named;
const repository = () => {
  named ??= run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"]);
  return named;
};

const ISSUE = `number title url body state createdAt lastEditedAt labels(first:20){nodes{name}}
  comments(last:50){nodes{id url body createdAt authorAssociation author{__typename login}}}
  timelineItems(last:100,itemTypes:[CROSS_REFERENCED_EVENT]){nodes{...on CrossReferencedEvent{
    source{...on PullRequest{number title mergedAt}}}}}`;
const OTHER = `...on Issue{number title closedAt stateReason labels(first:20){nodes{name}}}
  ...on PullRequest{number title closedAt:mergedAt}`;

export function load(numbers) {
  return [...ask(numbers, "issue", ISSUE).values()].map((issue) => ({
    ...issue,
    body: issue.body.replaceAll("\r\n", "\n"),
    labels: issue.labels.nodes.map((label) => label.name),
    comments: issue.comments.nodes.map((one) => ({
      ...one,
      author: one.author?.login ?? "ghost",
      bot: one.author?.__typename === "Bot",
    })),
    pulls: issue.timelineItems.nodes.map((one) => one.source).filter((pull) => pull?.mergedAt),
  }));
}

/** What every issue is compared with, read once. */
function world(issues) {
  const show = (path) => git("show", `origin/main:${path}`);
  const recorded = new Map();
  const recordsAt = (commit) => {
    if (!recorded.has(commit)) {
      const paths = commit ? git("ls-tree", "-r", "--name-only", commit, REGISTRY(), SPECS) : "";
      const read = (path) => git("show", `${commit}:${path}`);
      const all = paths.split("\n").filter(Boolean);
      recorded.set(commit, {
        items: all.includes(REGISTRY()) ? parseRegistry(read(REGISTRY())) : [],
        specs: new Map(
          all
            .filter((path) => path.startsWith(SPECS) && path.endsWith(".md"))
            .map((path) => [basename(path, ".md"), read(path)]),
        ),
      });
    }
    return recorded.get(commit);
  };
  const sources = {
    headings: headingsOfDocuments(show),
    rows: decisionLogOf(show),
    items: registryOf(show),
  };
  const records = new Map(issues.map((issue) => [issue.number, recordsFor(issue.body, sources)]));
  const numbers = new Set(
    issues.flatMap((issue) => [
      ...issuesIn(issue.body),
      ...records.get(issue.number).map((one) => one.number),
    ]),
  );
  const others = new Map();
  for (const [number, one] of ask([...numbers], "issueOrPullRequest", OTHER)) {
    others.set(number, {
      title: one.title,
      closedAt: one.closedAt,
      reason: one.stateReason,
      labels: one.labels?.nodes.map((label) => label.name) ?? [],
      kind: one.labels ? "issue" : "pull request",
    });
  }
  const adrs = config().knowledge?.adrs;
  const decisions = adrs
    ? adrsIn(git("ls-tree", "-r", "--name-only", "origin/main", "--", adrs).split("\n").filter(Boolean), show).map(
        (record) => ({
          ...record,
          at: new Date(git("log", "-1", "--format=%cI", "origin/main", "--", record.path)).toISOString(),
        }),
      )
    : [];
  return {
    now: Date.now(),
    decisions,
    issues: others,
    files: git("ls-tree", "-r", "--name-only", "origin/main").split("\n"),
    changed: (paths, since) =>
      git("log", `--since=${since}`, "--format=%h", "origin/main", "--", ...paths)
        .split("\n")
        .filter(Boolean).length,
    recordsOf: (issue) => records.get(issue.number),
    rewrittenOf: (issue) => {
      const then = git("rev-list", "-1", `--before=${baseline(issue).at}`, "origin/main");
      return rewrittenFor(issue, recordsAt(then), recordsAt("origin/main"));
    },
  };
}

export function check(numbers) {
  git("fetch", "--quiet", "origin", "main");
  const issues = load(numbers);
  const around = world(issues);
  return issues.map((issue) => ({
    issue,
    result: freshness(issue, {
      ...around,
      records: around.recordsOf(issue),
      rewritten: around.rewrittenOf(issue),
    }),
  }));
}

const readyIssues = () =>
  JSON.parse(
    run("gh", [
      "issue",
      "list",
      "--label",
      READY(),
      "--state",
      "open",
      "--limit",
      "200",
      "--json",
      "number",
    ]),
  )
    .map((issue) => issue.number)
    .sort((a, b) => a - b);

/** Labels each ready issue that needs a look and keeps one comment on it up to date. */
function mark() {
  run("gh", [
    ...["label", "create", LABEL(), "--force", "--color", "d93f0b", "--description"],
    "The text may be out of date: correct or confirm it before starting",
  ]);
  for (const { issue, result } of check(readyIssues())) {
    const number = String(issue.number);
    const labelled = issue.labels.includes(LABEL());
    const note = issue.comments.findLast((one) => one.body.startsWith(MARK));
    if (result.fresh) {
      if (labelled) run("gh", ["issue", "edit", number, "--remove-label", LABEL()]);
      if (note) change("deleteIssueComment", note.id);
      if (labelled || note) console.log(`#${number} is fresh again`);
      continue;
    }
    const body = [
      MARK,
      "**This text may be out of date. Correct it or confirm it before you start.**",
      report(issue, result).split("\n\n").slice(1).join("\n\n").trim(),
      `When it still holds: \`node scripts/factory/issue-freshness.mjs --confirm ${number}\`.`,
    ].join("\n\n");
    if (!labelled) run("gh", ["issue", "edit", number, "--add-label", LABEL()]);
    if (note?.body.trim() === body.trim()) continue;
    // An edit notifies nobody, so the same issue does not ring every day.
    if (note) change("updateIssueComment", note.id, body);
    else run("gh", ["issue", "comment", number, "--body-file", "-"], body);
    console.log(`#${number} needs a look: ${result.stale.length} reasons`);
  }
}

function change(mutation, id, body) {
  const [type, input] = body ? [",$body:String!", ",body:$body"] : ["", ""];
  const query = `mutation($id:ID!${type}){${mutation}(input:{id:$id${input}}){clientMutationId}}`;
  const fields = [
    "-f",
    `query=${query}`,
    "-f",
    `id=${id}`,
    ...(body ? ["-f", `body=${body}`] : []),
  ];
  run("gh", ["api", "graphql", ...fields]);
}

/** Writes the text of an issue, stamped with when and against which commit it was read. */
export function confirm(issue, text, at, commit) {
  const number = String(issue.number);
  const body = confirmed(text, at, commit);
  if (issue.body.trim() !== body.trim())
    run("gh", ["issue", "edit", number, "--body-file", "-"], body);
  if (issue.labels.includes(LABEL()))
    run("gh", ["issue", "edit", number, "--remove-label", LABEL()]);
  return `#${number}: ${STAMP.exec(body)[0]}`;
}

function confirmNow(number, file) {
  git("fetch", "--quiet", "origin", "main");
  const [issue] = load([number]);
  const text = file ? readFileSync(file, "utf8") : issue.body;
  console.log(confirm(issue, text, new Date(), git("rev-parse", "--short=9", "origin/main")));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [first, second, file] = process.argv.slice(2);
  if (first === "--ready") {
    for (const { issue, result } of check(readyIssues())) {
      console.log(
        [result.fresh ? "fresh" : "CHECK", issue.number, issue.title, result.stale[0] ?? ""].join(
          "\t",
        ),
      );
    }
  } else if (first === "--mark") mark();
  else if (first === "--confirm" && /^\d+$/.test(second ?? "")) confirmNow(Number(second), file);
  else if (/^\d+$/.test(first ?? "")) {
    const [found] = check([Number(first)]);
    if (!found) {
      console.error(`there is no issue #${first}`);
      process.exit(2);
    }
    console.log(report(found.issue, found.result));
  } else {
    console.error("use: issue-freshness.mjs <issue> | --ready | --confirm <issue> [file] | --mark");
    process.exit(2);
  }
}
