#!/usr/bin/env node
// What was asked for, as requirements. Desires arrive as free text, in batches: the documents first (a
// requirements specification, a product brief), then requests, notes of meetings, answers. Each batch is a source, kept word for word with its paragraphs
// numbered. Converting it writes requirements in docs/desired/<item>.md, the file of the registry item
// each belongs to, citing the paragraphs it comes from; and a record, docs/desired/sources/<source>.md,
// that sets aside the paragraphs that ask for nothing. Every paragraph of a converted source is cited or
// set aside, so nothing asked for is lost. What is on main is frozen: a later source or a closed decision
// amends a requirement, and nothing else changes it. The rules are in docs/desired/README.md.
//
//   node scripts/factory/desired.mjs sources          every source, its paragraphs, and whether it is converted
//   node scripts/factory/desired.mjs units <source>   a source's paragraphs, as requirements cite them
//   node scripts/factory/desired.mjs check            every file of docs/desired
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { registryOf } from "./sources.mjs";

export const DESIRED = "docs/desired";
export const LEDGERS = "docs/desired/sources";
export const INTRO = "(introduction)";
const ID = /^([A-Z]{2,4})-(\d{3})$/;
const REQUIREMENT = /^### ([A-Z]{2,4}-\d{3}): (.+)$/;
const FIELD = /^(From|Amended by|Withdrawn by): (.+)$/;

const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

/** A name in plain letters: a chapter's before any bracket or dash, or a file's. */
export const slugOf = (name) =>
  plain(name.split(/ \(| — | - /)[0])
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** What is not a paragraph: a picture, its caption, a table's rule. */
const ASIDE = /^> _\[image|^Picture \d+:|^\|[\s|:-]+\|$/;

/**
 * The paragraphs of a text under its headings of `level`, numbered per heading: every line of text,
 * item of a list and row of a table, but no heading, picture, caption or table's first row. Text
 * before the first heading is under INTRO.
 */
function sectionsOf(lines, level, first) {
  const sections = [{ name: INTRO, units: [] }];
  let previous = "";
  for (const [index, line] of lines.entries()) {
    const heading = /^(#+) (.+)$/.exec(line);
    if (heading && heading[1].length === level)
      sections.push({ name: heading[2].trim(), units: [] });
    else if (!heading && line.trim() && !ASIDE.test(line.trim())) {
      const header = line.startsWith("|") && !previous.startsWith("|");
      const section = sections.at(-1);
      if (!header)
        section.units.push({ n: section.units.length + 1, line: first + index, text: line.trim() });
    }
    if (line.trim()) previous = line;
  }
  return sections.filter((one) => one.units.length > 0);
}

/**
 * A document as sources, one per chapter (## ), numbered per section (### ):
 * "<document id>/<chapter> > <section> ¶n".
 */
export function documentSources({ id: doc, path }, text) {
  const lines = text.split(/\r?\n/);
  const starts = lines.flatMap((line, index) => (/^## /.test(line) ? [index] : []));
  return starts
    .map((start, index) => {
      const name = lines[start].slice(3).trim();
      const body = lines.slice(start + 1, starts[index + 1] ?? lines.length);
      const sections = sectionsOf(body, 3, start + 2);
      return { id: `${doc}/${slugOf(name)}`, name, path, sections, sectioned: true };
    })
    .filter((source) => source.sections.length > 0);
}

/** A batch of desires as a source, numbered through: "desires/<file> ¶n". */
export function desireSource(path, text) {
  const lines = text.split(/\r?\n/);
  const title =
    lines
      .find((line) => /^# /.test(line))
      ?.slice(2)
      .trim() ?? basename(path, ".md");
  const units = sectionsOf(lines, 0, 1).flatMap((one) => one.units);
  return {
    id: `desires/${basename(path, ".md")}`,
    name: title,
    path,
    sections: [{ name: null, units: units.map((unit, index) => ({ ...unit, n: index + 1 })) }],
    sectioned: false,
  };
}

/** Every paragraph of the sources, by the reference that cites it. */
export function unitsOf(sources) {
  const units = new Map();
  for (const source of sources) {
    for (const section of source.sections) {
      for (const unit of section.units) {
        const reference = source.sectioned
          ? `${source.id} > ${section.name} ¶${unit.n}`
          : `${source.id} ¶${unit.n}`;
        units.set(reference, { ...unit, source: source.id, section: section.name, reference });
      }
    }
  }
  return units;
}

/**
 * A citation: a paragraph, "<document id>/<chapter> > <section> ¶n" or "desires/<file> ¶n", or a
 * decision, "#n".
 */
export function citationOf(text) {
  const value = text.trim();
  if (/^#\d+$/.test(value)) return { decision: Number(value.slice(1)) };
  const match = /^([a-z0-9-]+\/[a-z0-9-]+)(?: > (.+?))? ¶(\d+)$/.exec(value);
  if (!match) return null;
  return { source: match[1], reference: value };
}

const list = (text) =>
  text
    .split(";")
    .map((one) => one.trim())
    .filter(Boolean);

/** A change of a requirement: "<citation>: <what changes>". */
const changeOf = (text) => {
  const at = text.indexOf(": ");
  return at < 0
    ? { cite: null, words: text }
    : { cite: text.slice(0, at).trim(), words: text.slice(at + 2).trim() };
};

/** An item's desired requirements. */
export function parseDesired(text) {
  const desired = { title: null, code: null, requirements: [] };
  let current = null;
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const code = /^Code: (.+)$/.exec(line);
    if (/^# /.test(line)) desired.title = line.slice(2).trim();
    else if (code && !current) desired.code = code[1].trim();
    else if (/^### /.test(line)) {
      const [, id, name] = REQUIREMENT.exec(line) ?? [null, null, line.slice(4).trim()];
      current = { id, name, line: index + 1, words: "", sources: [], amended: [], withdrawn: [] };
      desired.requirements.push(current);
    } else if (/^##? /.test(line)) current = null;
    else if (current) {
      const field = FIELD.exec(line);
      if (field?.[1] === "From") current.sources.push(...list(field[2]));
      else if (field?.[1] === "Amended by") current.amended.push(changeOf(field[2]));
      else if (field?.[1] === "Withdrawn by") current.withdrawn.push(changeOf(field[2]));
      else if (line.trim()) current.words += `${current.words ? " " : ""}${line.trim()}`;
    }
  }
  return desired;
}

/** The record of a source's conversion: what it set aside, and what it found in conflict. */
export function parseLedger(text) {
  const ledger = { source: null, aside: [], conflicts: [] };
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    const source = /^Source: (.+)$/.exec(line);
    const item = /^- (.+? ¶\d+) \((.+)\)$/.exec(line);
    const conflict = /^- Conflict: (.+)$/.exec(line);
    if (source) ledger.source = source[1].trim();
    else if (conflict) ledger.conflicts.push({ line: index + 1, text: conflict[1] });
    else if (item)
      ledger.aside.push({ line: index + 1, reference: item[1].trim(), reason: item[2].trim() });
    else if (/^- /.test(line))
      ledger.aside.push({ line: index + 1, reference: line.slice(2).trim(), reason: null });
  }
  return ledger;
}

/** Every citation a requirement makes: where it comes from, and what amended or withdrew it. */
const citationsIn = (one) =>
  [
    ...one.sources,
    ...one.amended.map((change) => change.cite),
    ...one.withdrawn.map((change) => change.cite),
  ].filter(Boolean);

/**
 * What is wrong with docs/desired, as lines: `desired` and `ledgers` are [path, text] pairs, `before`
 * reads a path as main has it, or answers null.
 */
export function problemsOf({ desired, ledgers, sources, items, before = () => null }) {
  const found = [];
  const units = unitsOf(sources);
  const known = new Set(sources.map((source) => source.id));
  const converted = new Map();
  for (const [path, text] of ledgers) {
    const ledger = parseLedger(text);
    if (!known.has(ledger.source ?? ""))
      found.push(`${path}: "Source: ${ledger.source}" is not a source`);
    else converted.set(ledger.source, { path, ledger });
  }

  const cited = new Map();
  const codes = new Map();
  for (const [path, text] of desired) {
    const item = basename(path, ".md");
    const file = parseDesired(text);
    const say = (line, what) => found.push(`${path}${line ? `:${line}` : ""}: ${what}`);
    if (!items.includes(item)) say(0, "the registry has no item with this name");
    if (!/^[A-Z]{2,4}$/.test(file.code ?? ""))
      say(0, '"Code: " must be two to four capital letters');
    else if (codes.has(file.code)) say(0, `the code ${file.code} is ${codes.get(file.code)}'s too`);
    else codes.set(file.code, item);
    const ids = new Set();
    for (const one of file.requirements) {
      const tell = (what) => say(one.line, `${one.id ?? `"${one.name}"`} ${what}`);
      if (!one.id) {
        tell('must open with "### <code>-<three digits>: <name>"');
        continue;
      }
      if (ID.exec(one.id)?.[1] !== file.code) tell(`does not start with the code ${file.code}`);
      if (ids.has(one.id)) tell("is there twice");
      ids.add(one.id);
      if (!one.words) tell("does not say what is asked for");
      if (one.sources.length === 0) tell('has no "From"');
      for (const change of [...one.amended, ...one.withdrawn]) {
        if (!change.cite || !change.words)
          tell('has a change that does not read "<citation>: <what changes>"');
      }
      for (const text of citationsIn(one)) {
        const citation = citationOf(text);
        if (!citation) tell(`cites what is neither a paragraph nor a decision: ${text}`);
        else if (citation.source) {
          if (!units.has(citation.reference)) tell(`cites a paragraph that is not there: ${text}`);
          else if (!converted.has(citation.source))
            tell(`cites ${citation.source}, which has no record in ${LEDGERS}`);
          cited.set(citation.reference, [...(cited.get(citation.reference) ?? []), one.id]);
        }
      }
    }
    const old = before(path);
    if (old) found.push(...thawed(parseDesired(old), file).map((what) => `${path}: ${what}`));
  }

  for (const [source, { path, ledger }] of converted) {
    const aside = new Set();
    for (const one of ledger.aside) {
      if (!one.reason)
        found.push(
          `${path}:${one.line}: set aside as "- <paragraph> (<reason>)": ${one.reference}`,
        );
      else if (!units.has(one.reference) || units.get(one.reference).source !== source)
        found.push(
          `${path}:${one.line}: sets aside a paragraph of ${source} that is not there: ${one.reference}`,
        );
      else if (cited.has(one.reference))
        found.push(
          `${path}:${one.line}: ${one.reference} is set aside and cited by ${cited.get(one.reference).join(", ")}`,
        );
      else aside.add(one.reference);
    }
    for (const conflict of ledger.conflicts)
      found.push(`${path}:${conflict.line}: a conflict waits for a decision: ${conflict.text}`);
    const missed = [...units.values()].filter(
      (unit) => unit.source === source && !cited.has(unit.reference) && !aside.has(unit.reference),
    );
    if (missed.length > 0)
      found.push(
        `${path}: no requirement cites ${missed.length > 8 ? `${missed.length} paragraphs, from ` : ""}${missed
          .slice(0, 8)
          .map((unit) => unit.reference)
          .join("; ")}, and none is set aside`,
      );
  }
  return found;
}

/** What a requirement on main may not lose: its words and sources, its changes, itself. */
function thawed(before, now) {
  const found = [];
  const ids = new Map(now.requirements.map((one) => [one.id, one]));
  const keep = (list) => list.map((change) => `${change.cite}: ${change.words}`);
  for (const one of before.requirements) {
    const kept = ids.get(one.id);
    if (!kept)
      found.push(`${one.id} is on main: withdraw it with "Withdrawn by: <citation>: <why>"`);
    else if (kept.words !== one.words || kept.sources.join(";") !== one.sources.join(";"))
      found.push(`${one.id} is on main: amend it with "Amended by: <citation>: <what changes>"`);
    else if (
      !keep(one.amended).every((change) => keep(kept.amended).includes(change)) ||
      !keep(one.withdrawn).every((change) => keep(kept.withdrawn).includes(change))
    )
      found.push(`${one.id} lost a change`);
  }
  return found;
}

/** A fingerprint of a source's conversion: its record and every item file, as they stand. */
export const fingerprint = (texts) =>
  createHash("sha1").update(texts.join("\u0000")).digest("hex").slice(0, 12);

// ---- Reading the repository --------------------------------------------------------------------

const markdown = (folder) =>
  existsSync(folder)
    ? readdirSync(folder)
        .filter((name) => name.endsWith(".md") && name !== "README.md")
        .map((name) => join(folder, name))
    : [];

/** Every source: the chapters of each document, then each batch of desires. */
export function allSources(
  read = (path) => readFileSync(path, "utf8"),
  desires = markdown(config().desires),
) {
  return [
    ...config().documents.flatMap((doc) => documentSources(doc, read(doc.path))),
    ...desires.map((path) => desireSource(path, read(path))),
  ];
}

/** Every desired requirement, by item, for the specs and the dashboard. */
export function desiredRequirements(read, paths) {
  return paths.flatMap((path) =>
    parseDesired(read(path))
      .requirements.filter((one) => one.id)
      .map((one) => ({ ...one, item: basename(path, ".md") })),
  );
}

/** The record of a source's conversion: its path. */
export const ledgerOf = (source) => join(LEDGERS, `${source.replace("/", "-")}.md`);

export function checkRepository() {
  const items = registryOf((path) => readFileSync(path, "utf8")).map((item) => item.id);
  const pairs = (paths) => paths.map((path) => [path, readFileSync(path, "utf8")]);
  return problemsOf({
    desired: pairs(markdown(DESIRED)),
    ledgers: pairs(markdown(LEDGERS)),
    sources: allSources(),
    items,
    before: (path) => {
      try {
        return execFileSync("git", ["show", `origin/main:${path}`], {
          encoding: "utf8",
          stdio: ["ignore", "pipe", "ignore"],
        });
      } catch {
        return null;
      }
    },
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [command = "check", ...rest] = process.argv.slice(2);
  const sources = allSources();
  if (command === "sources") {
    for (const source of sources) {
      const count = source.sections.reduce((sum, one) => sum + one.units.length, 0);
      const state = existsSync(ledgerOf(source.id)) ? "converted" : "not converted";
      console.log(`${source.id.padEnd(48)} ${String(count).padStart(4)} paragraphs  ${state}`);
    }
  } else if (command === "units") {
    const source = sources.find((one) => one.id === rest[0]);
    if (!source) {
      console.error(`No source "${rest[0]}". See: node scripts/factory/desired.mjs sources`);
      process.exit(2);
    }
    console.log(`# ${source.name}\n\nSource: ${source.id}\nRecord: ${ledgerOf(source.id)}`);
    for (const section of source.sections) {
      if (section.name) console.log(`\n## ${section.name}\n`);
      for (const unit of section.units) {
        const reference = source.sectioned
          ? `${source.id} > ${section.name} ¶${unit.n}`
          : `${source.id} ¶${unit.n}`;
        console.log(`${reference} (l.${unit.line})\n  ${unit.text}`);
      }
    }
  } else if (command === "check") {
    const found = checkRepository();
    for (const line of found) console.error(line);
    const items = markdown(DESIRED).length;
    console.log(
      `${items} items, ${markdown(LEDGERS).length} sources converted, ${found.length} problems`,
    );
    process.exitCode = found.length > 0 ? 1 : 0;
  } else {
    console.error("use: desired.mjs sources | units <source> | check");
    process.exit(2);
  }
}
