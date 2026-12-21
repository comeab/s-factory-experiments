// What the documents of desires say, and what was decided about them since. A document decides until a
// recorded decision says otherwise, but its text never changes, so whoever opens it alone builds the
// replaced rule. The records that say so: the decision log (config().decisionLog) cites a document by
// line (l.120) or by heading ("Chapter > Section"), and the registry cites it by heading, under each
// item's `sources:`. This reads the citations backwards.
import { config } from "./config.mjs";

/** A document's headings, each with its first line, its last and its path. */
export function headingsOf(text, doc = null) {
  const lines = text.split(/\r?\n/);
  const path = [];
  const headings = [];
  for (const [index, line] of lines.entries()) {
    const match = /^(#+) (.+)$/.exec(line);
    if (!match) continue;
    const level = match[1].length;
    path.length = level - 1;
    path[level - 1] = match[2].trim();
    headings.push({ level, line: index + 1, path: path.filter(Boolean) });
  }
  return headings.map((heading, index) => {
    const next = headings.slice(index + 1).find((other) => other.level <= heading.level);
    const end = next ? next.line - 1 : lines.length;
    return { ...heading, doc, end, text: lines.slice(heading.line - 1, end).join("\n") };
  });
}

const plain = (text) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f“”«»"]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const withoutLines = (citation) => citation.replace(/\s*\(l{1,2}\.[^)]*\)\s*$/, "");

/** The headings of every document of config().documents, each knowing its document's id. */
export const headingsOfDocuments = (read, documents = config().documents) =>
  documents.flatMap(({ id, path }) => headingsOf(read(path), id));

/**
 * The headings a citation names: "Chapter > Section", or the section alone, in any document; or
 * "<document id>/Chapter > Section", in that one.
 */
export function cited(headings, citation) {
  const [, doc, rest] = /^([a-z0-9-]+)\/(.+)$/.exec(citation.trim()) ?? [null, null, citation];
  const names = withoutLines(rest).split(" > ").map(plain);
  return headings.filter((heading) => {
    if (doc && heading.doc !== doc) return false;
    const path = heading.path.map(plain);
    return path.at(-1) === names.at(-1) && names.every((name) => path.includes(name));
  });
}

/** The section a line is in: the innermost one. */
export const sectionAt = (headings, line) =>
  headings.findLast((heading) => heading.line <= line && line <= heading.end);

/** The lines a text cites, as l.2164, l.286–288 or l.1606-1607. */
export function citedLines(text) {
  return [...text.matchAll(/\bl\.\s?(\d+)(?:\s?[–-]\s?(?:l\.)?(\d+))?/g)].map(([, from, to]) => ({
    from: Number(from),
    to: Number(to ?? from),
  }));
}

export const issuesIn = (text) => [
  ...new Set([...text.matchAll(/(?<![\w/&])#(\d+)\b/g)].map(([, number]) => Number(number))),
];

/**
 * The rows of the decision log, a Markdown table: each question, with its state (Open, Answered,
 * Partial or Interim) and the issues that answer it.
 */
export function parseDecisionLog(text) {
  const rows = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.startsWith("| ") || /^\| (?:ID|Question|---)/.test(line)) continue;
    const cells = line
      .slice(1, line.trimEnd().endsWith("|") ? line.trimEnd().length - 1 : undefined)
      .split(/(?<!\\)\|/)
      .map((cell) => cell.trim());
    const at = cells.findIndex((cell) => /^\*{0,2}(?:Answered|Partial|Interim|Open)\b/.test(cell));
    if (at < 0) continue;
    const state = /(?:Answered|Partial|Interim|Open)/.exec(cells[at])[0];
    const answer = cells.slice(at).join(" ");
    rows.push({
      line: index + 1,
      question: cells.find((cell) => cell && !/^(?:—|[ /])*$/.test(cell)) ?? "",
      state,
      answer,
      issues: state === "Open" ? [] : issuesIn(answer),
      text: line,
    });
  }
  return rows;
}

const scalar = (value) => value.trim().replace(/^(["'])(.*)\1$/, "$2");

/** The registry, in the one shape docs/factory/registry.md gives it. */
export function parseRegistry(text) {
  const items = [];
  let target = null; // the item or the part being read
  let key = null;
  let column = 0; // where the key being read starts
  let folded = null; // adds a line to the text being read, when that goes on below its key
  const start = (value, put) => {
    const block = /^[>|]-?$/.test(value);
    let whole = block ? "" : scalar(value);
    put(whole);
    folded = (more) => {
      whole = `${whole} ${more}`.trim();
      put(whole);
    };
  };
  for (const line of text.split(/\r?\n/)) {
    const indent = line.search(/\S/);
    // Below a part's field, or a list's entry, deeper lines are its text, whatever they look like.
    if (folded && indent > column) {
      folded(line.trim());
      continue;
    }
    if (indent < 0 || line[indent] === "#") continue;
    folded = null;
    const entry = /^ {6}- (.*)$/.exec(line);
    if (entry && key === "sources") {
      const { sources } = target;
      const at = sources.length;
      column = 6;
      start(entry[1], (value) => {
        sources[at] = value;
      });
      continue;
    }
    const field = /^ *(- )?([a-z]+):(?: (.*))?$/.exec(line);
    if (!field || indent < 2) continue;
    const [, opens, name, value = ""] = field;
    if (opens) {
      target = indent === 2 ? { sources: [], parts: [] } : { decisions: [] };
      if (indent === 2) items.push(target);
      else items.at(-1).parts.push(target);
    } else if (indent === 4) target = items.at(-1);
    if (!target) continue;
    key = name;
    column = indent + (opens ? 2 : 0);
    const owner = target;
    if (key === "decisions") owner.decisions = (value.match(/\d+/g) ?? []).map(Number);
    else if (key !== "sources" && key !== "parts") {
      start(value, (whole) => {
        owner[name] = whole;
      });
    }
  }
  return items;
}

/** What was settled, or is still open, about a section: the rows that cite it, in their own order. */
export function rowsAbout(headings, heading, rows) {
  return rows.filter(
    (row) =>
      citedLines(row.text).some(({ from, to }) => from <= heading.end && to >= heading.line) ||
      pathsIn(row.text).some((path) =>
        cited(headings, path).some(
          (one) => one.doc === heading.doc && one.line >= heading.line && one.line <= heading.end,
        ),
      ),
  );
}

/** "Chapter > Section" citations, which a cell separates with semicolons. */
const pathsIn = (row) =>
  row
    .split(/[|;]/)
    .filter((piece) => piece.includes(" > "))
    .map((piece) => piece.trim());

/** The registry's parts built on the section, each with the decisions recorded for it. */
export function partsAbout(headings, heading, items) {
  return items.flatMap((item) =>
    item.sources.some((citation) => cited(headings, citation).some((one) => one.doc === heading.doc && one.line === heading.line),
    )
      ? item.parts.map((part) => ({ item: item.id, scope: item.scope, ...part }))
      : [],
  );
}

/** The registry at config().registry.path, as `read` gives it. */
export const registryOf = (read) => parseRegistry(read(config().registry.path));

/** The decision log, or no rows when the project keeps none. */
export const decisionLogOf = (read) =>
  config().decisionLog ? parseDecisionLog(read(config().decisionLog)) : [];
