#!/usr/bin/env node
// A section of the documents of desires with what was decided about it since. A document decides, and
// needs no one's word to be built from, until a recorded decision says otherwise: this is where such a
// decision shows.
//
//   node scripts/factory/section.mjs 120                     the section at a line of the first document
//   node scripts/factory/section.mjs brief:120               the section at a line of document "brief"
//   node scripts/factory/section.mjs "Projects > Archiving"  the sections whose path has these words
//   node scripts/factory/section.mjs --changes               every section with a decision, in order
//   node scripts/factory/section.mjs --questions             every question asked of the documents, for
//                                                            the reader to judge which bear on the work
import { existsSync, readFileSync } from "node:fs";
import { config } from "./config.mjs";
import {
  decisionLogOf,
  headingsOfDocuments,
  partsAbout,
  registryOf,
  rowsAbout,
  sectionAt,
} from "./sources.mjs";

const read = (path) => readFileSync(path, "utf8");
const { documents, decisionLog } = config();
if (documents.length === 0) {
  console.error("factory.config.mjs names no documents of desires.");
  process.exit(2);
}
const fileOf = (doc) => documents.find((one) => one.id === doc).path;

const headings = headingsOfDocuments(read);
const rows = decisionLogOf(read);
const items = existsSync(config().registry.path) ? registryOf(read) : [];

// A longer section is read in the file, from the lines given.
const LINES = 60;

const short = (text, length) => (text.length > length ? `${text.slice(0, length)}…` : text);
const place = (heading) =>
  `${heading.doc}/${heading.path.slice(1).join(" > ")}  (${fileOf(heading.doc)}:${heading.line})`;
const tell = (row, length) =>
  `- ${row.state}, ${decisionLog}:${row.line}\n  Question: ${short(row.question, length)}\n  ${short(row.answer, length)}`;

function section(heading) {
  const about = rowsAbout(headings, heading, rows);
  const built = partsAbout(headings, heading, items);
  const parts = built.filter((part) => part.decisions.length > 0);
  console.log(`\n# ${place(heading)}, to line ${heading.end}`);
  const lines = heading.text.split("\n").slice(1);
  if (lines.length <= LINES) console.log(`\n${lines.join("\n").trim()}`);
  console.log(
    about.length > 0
      ? `\nDecided or asked about this text:\n${about.map((row) => tell(row, 700)).join("\n")}`
      : "\nNo recorded decision cites this text, so it holds as written.",
  );
  console.log(
    "\nA decision may cite another section: `--questions` lists them all, to judge by reading.",
  );
  if (parts.length > 0) {
    console.log("\nDecisions on the features built from it, which may change it too:");
    for (const part of parts) {
      console.log(`- ${part.item}, ${part.name}: ${part.decisions.map((n) => `#${n}`).join(", ")}`);
    }
  }
  const specs = [...new Set(built.map((part) => `docs/specs/${part.item}.md`))].filter((path) =>
    existsSync(path),
  );
  if (specs.length > 0) console.log(`\nWhat the system does today: ${specs.join(", ")}`);
}

function find(query) {
  const line = /^(?:([a-z0-9-]+):)?(\d+)$/.exec(query);
  if (line) {
    const doc = line[1] ?? documents[0].id;
    const own = headings.filter((heading) => heading.doc === doc);
    return [sectionAt(own, Number(line[2]))].filter(Boolean);
  }
  const words = query.toLowerCase().split(" > ");
  const matches = headings.filter((heading) => {
    const path = heading.path.join(" > ").toLowerCase();
    return words.every((word) => path.includes(word));
  });
  // A section stands for the ones under it.
  return matches.filter(
    (one) => !matches.some((o) => o !== one && o.line < one.line && o.end >= one.end),
  );
}

const [query] = process.argv.slice(2);
if (query === "--changes") {
  for (const heading of headings) {
    const under = headings.filter(
      (h) => h.doc === heading.doc && h.line > heading.line && h.end <= heading.end,
    );
    const below = new Set(under.flatMap((h) => rowsAbout(headings, h, rows)));
    const own = rowsAbout(headings, heading, rows).filter((r) => !below.has(r));
    const settled = own.filter((row) => row.state !== "Open");
    if (settled.length === 0) continue;
    console.log(`\n# ${place(heading)}\n${settled.map((row) => tell(row, 300)).join("\n")}`);
  }
} else if (query === "--questions") {
  for (const { line, state, question, issues } of rows) {
    const by = issues.length > 0 ? `, ${issues.map((n) => `#${n}`).join(" ")}` : "";
    console.log(`${line} (${state}${by}): ${question}`);
  }
} else {
  const found = query ? find(query) : [];
  if (found.length === 0) {
    console.error(
      'use: section.mjs [<document>:]<line> | "<words of a heading>" | --changes | --questions',
    );
    process.exit(2);
  }
  if (found.length > 12) {
    console.error(`${found.length} sections match; say more of the path:`);
    for (const heading of found.slice(0, 40)) console.error(`- ${place(heading)}`);
    process.exit(2);
  }
  found.forEach(section);
}
