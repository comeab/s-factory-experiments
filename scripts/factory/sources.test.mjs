import assert from "node:assert/strict";
import { test } from "node:test";
import { configure } from "./config.mjs";
import {
  cited,
  citedLines,
  decisionLogOf,
  headingsOf,
  headingsOfDocuments,
  issuesIn,
  parseDecisionLog,
  parseRegistry,
  partsAbout,
  registryOf,
  rowsAbout,
  sectionAt,
} from "./sources.mjs";

const BRIEF = `# Product brief

## Projects

A project groups tasks.

### Role in the product

Each user has projects.
A project has one owner.

### Archiving

An archived project is read-only.

## Tasks

### Due dates

A task may have a due date.
`;
const NOTES = `# Notes

## Projects

### Archiving

Archiving needs the owner.
`;
const LOG = `| Question | Section | State | Answer |
| --- | --- | --- | --- |
| Who may archive? | l.14 | Answered | Only the owner, #12. |
| Must a task have a due date? | Tasks > Due dates | Open | — |
| Can an owner hand over a project? | Projects > Role in the product | Partial | For now by support, #34. |
`;
const REGISTRY = `items:
  - id: projects
    title: Projects
    sources:
      - brief/Projects > Role in the product
    parts:
      - name: Owner
        state: ready
        decisions: [34]
`;
const files = {
  "docs/brief.md": BRIEF,
  "docs/notes.md": NOTES,
  "docs/decisions.md": LOG,
  "requirements/registry.yaml": REGISTRY,
};
const read = (path) => files[path];
configure({
  documents: [
    { id: "brief", path: "docs/brief.md" },
    { id: "notes", path: "docs/notes.md" },
  ],
  decisionLog: "docs/decisions.md",
});
const headings = headingsOfDocuments(read);
const rows = decisionLogOf(read);
const items = registryOf(read);

test("a line leads to its section, and to the decisions that changed it", () => {
  const section = sectionAt(headingsOf(BRIEF, "brief"), 14);
  assert.deepEqual(section.path, ["Product brief", "Projects", "Archiving"]);
  assert.deepEqual(
    rowsAbout(headings, section, rows).map((row) => [row.state, row.issues]),
    [["Answered", [12]]],
  );
  const role = cited(headings, "Projects > Role in the product")[0];
  assert.deepEqual(
    rowsAbout(headings, role, rows).map((row) => row.state),
    ["Partial"],
  );
  assert.deepEqual(
    partsAbout(headings, role, items).map((part) => [part.item, part.name, part.decisions]),
    [["projects", "Owner", [34]]],
  );
});

test("a citation names a section in any document, or in the one its prefix names", () => {
  assert.deepEqual(
    cited(headings, "Projects > Archiving").map((one) => one.doc),
    ["brief", "notes"],
  );
  assert.deepEqual(
    cited(headings, "notes/Projects > Archiving").map((one) => [one.doc, one.line]),
    [["notes", 5]],
  );
  assert.deepEqual(cited(headings, "brief/Tasks > Due dates (l.20)").length, 1);
  assert.deepEqual(cited(headings, "brief/Tasks > Archiving"), []);
});

test("a project without a decision log has no rows", () => {
  configure({ decisionLog: null });
  assert.deepEqual(decisionLogOf(read), []);
  assert.equal(parseDecisionLog(LOG).length, 3);
});

test("reads the registry, with text that looks like a field", () => {
  const text = `# The registry
items:
  - id: projects
    title: "Projects: the user's own"
    scope: now
    sources:
      - Projects > Role
      - >-
        Projects > A long
        heading
    parts:
      - name: Owner
        state: provisional
        decisions: [12, 34]
        assumption: >-
          The owner stays
          one: for now.
      - name: Archive
        state: ready
    issue: 148
`;
  assert.deepEqual(parseRegistry(text), [
    {
      id: "projects",
      title: "Projects: the user's own",
      scope: "now",
      sources: ["Projects > Role", "Projects > A long heading"],
      parts: [
        {
          name: "Owner",
          state: "provisional",
          decisions: [12, 34],
          assumption: "The owner stays one: for now.",
        },
        { name: "Archive", state: "ready", decisions: [] },
      ],
      issue: "148",
    },
  ]);
});

test("reads lines and issues as the documents cite them", () => {
  assert.deepEqual(citedLines("(l.2164; l.286–288, l. 1606-1607)"), [
    { from: 2164, to: 2164 },
    { from: 286, to: 288 },
    { from: 1606, to: 1607 },
  ]);
  assert.deepEqual(issuesIn("#12, #12 and (#34), not a/b#56 or &#39;"), [12, 34]);
});
