import assert from "node:assert/strict";
import { test } from "node:test";
import {
  citationOf,
  desireSource,
  documentSources,
  parseDesired,
  parseLedger,
  problemsOf,
  slugOf,
  unitsOf,
} from "./desired.mjs";

const BRIEF = `# Product brief

## Projects (the user's own)

The chapter's opening words.

### Role in the product

One owner per project.
- It is set once.

> _[image 1 in the source document - not reproduced here]_

Picture 1: the project page

| Field | Rule |
| --- | --- |
| Title | required |

#### A subsection

Its paragraph counts in the section above.

### Introduced changes (spreadsheet → product)

- Archiving is new.

## Glossary

Words.
`;
const BATCH = `# Export to PDF

Asked by the support team, by email.

- The export carries the logo.
- The export is a PDF.
`;
const sources = [
  ...documentSources({ id: "brief", path: "docs/brief.md" }, BRIEF),
  desireSource("docs/desires/2027-01-15-export.md", BATCH),
];
const P = "brief/projects";
const PROJECTS = (more = "") => `# Projects

Code: PR

## Role in the product

### PR-001: One owner per project

Each project has one owner, set once.

From: ${P} > Role in the product ¶1; ${P} > Role in the product ¶2

### PR-002: The title is required

Each project has a title.

From: ${P} > Role in the product ¶3; ${P} > Role in the product ¶4
${more}`;
const LEDGER = (more = "") => `# ${P}

Source: ${P}
Converted: 2026-12-20

## Set aside

- ${P} > (introduction) ¶1 (context)
- ${P} > Introduced changes (spreadsheet → product) ¶1 (repeats PR-001)
${more}`;
const world = (fields = {}) => ({
  desired: [["docs/desired/projects.md", PROJECTS()]],
  ledgers: [["docs/desired/sources/brief-projects.md", LEDGER()]],
  sources,
  items: ["projects", "exports"],
  ...fields,
});

test("a source's paragraphs are its lines, list items and table rows: a document's per section, a batch's through", () => {
  assert.equal(
    slugOf("Offline Mode Requirements — Field Role (draft)"),
    "offline-mode-requirements",
  );
  assert.deepEqual(
    [...unitsOf(sources).keys()],
    [
      `${P} > (introduction) ¶1`,
      `${P} > Role in the product ¶1`,
      `${P} > Role in the product ¶2`,
      `${P} > Role in the product ¶3`,
      `${P} > Role in the product ¶4`,
      `${P} > Introduced changes (spreadsheet → product) ¶1`,
      "brief/glossary > (introduction) ¶1",
      "desires/2027-01-15-export ¶1",
      "desires/2027-01-15-export ¶2",
      "desires/2027-01-15-export ¶3",
    ],
  );
  assert.equal(unitsOf(sources).get(`${P} > Role in the product ¶3`).text, "| Title | required |");
  assert.deepEqual(citationOf(`${P} > Role in the product ¶3`), {
    source: P,
    reference: `${P} > Role in the product ¶3`,
  });
  assert.deepEqual(citationOf("desires/2027-01-15-export ¶2"), {
    source: "desires/2027-01-15-export",
    reference: "desires/2027-01-15-export ¶2",
  });
  assert.deepEqual(citationOf("#31"), { decision: 31 });
  assert.equal(citationOf("the second paragraph"), null);
});

test("a converted source passes when every paragraph is cited by an item or set aside", () => {
  assert.deepEqual(problemsOf(world()), []);
  const [one] = parseDesired(PROJECTS()).requirements;
  assert.deepEqual([one.id, one.name, one.sources.length], ["PR-001", "One owner per project", 2]);
  assert.deepEqual(parseLedger(LEDGER()).aside[1], {
    line: 9,
    reference: `${P} > Introduced changes (spreadsheet → product) ¶1`,
    reason: "repeats PR-001",
  });
  const short = world({
    ledgers: [
      ["docs/desired/sources/brief-projects.md", LEDGER().split("\n").slice(0, -2).join("\n")],
    ],
  });
  assert.deepEqual(problemsOf(short), [
    `docs/desired/sources/brief-projects.md: no requirement cites ${P} > Introduced changes (spreadsheet → product) ¶1, and none is set aside`,
  ]);
});

test("a batch's requirements may go to several items, and may change one already there", () => {
  const projects = PROJECTS(`Amended by: desires/2027-01-15-export ¶3: a project exports as a PDF.\n`);
  const exports = `# Exports\n\nCode: EX\n\n### EX-001: Logo on the export\n\nAn export carries the logo.\n\nFrom: desires/2027-01-15-export ¶2\n`;
  const ledger =
    "# export\n\nSource: desires/2027-01-15-export\n\n- desires/2027-01-15-export ¶1 (who asks, and how)\n";
  const found = problemsOf(
    world({
      desired: [
        ["docs/desired/projects.md", projects],
        ["docs/desired/exports.md", exports],
      ],
      ledgers: [...world().ledgers, ["docs/desired/sources/desires-2027-01-15-export.md", ledger]],
    }),
  );
  assert.deepEqual(found, []);
});

test("the check refuses what cannot be traced, and a conflict until a decision settles it", () => {
  const projects = PROJECTS(`
### PX-003: No source

Something.

From: ${P} > Role in the product ¶9; desires/2027-01-15-export ¶2
Amended by: because
`);
  const found = problemsOf(
    world({
      desired: [
        ["docs/desired/projects.md", projects],
        ["docs/desired/nothing.md", "# Nothing\n\nCode: PR\n"],
      ],
      ledgers: [
        [
          "docs/desired/sources/brief-projects.md",
          LEDGER(
            `\n## Conflicts\n\n- Conflict: ¶2 contradicts PR-001.\n- ${P} > Role in the product ¶1 (context)\n- ${P} > Role in the product ¶7\n`,
          ),
        ],
      ],
    }),
  ).join("\n");
  assert.match(found, /nothing\.md: the registry has no item with this name/);
  assert.match(found, /the code PR is projects's too/);
  assert.match(found, /PX-003 does not start with the code PR/);
  assert.match(found, /cites a paragraph that is not there: brief\/projects > Role in the product ¶9/);
  assert.match(found, /cites desires\/2027-01-15-export, which has no record/);
  assert.match(found, /a change that does not read/);
  assert.match(found, /a conflict waits for a decision: ¶2 contradicts PR-001/);
  assert.match(found, /Role in the product ¶1 is set aside and cited by PR-001/);
  assert.match(found, /set aside as "- <paragraph> \(<reason>\)"/);
});

test("a requirement on main changes only by a citation's amendment or withdrawal", () => {
  const before = (path) => (path.endsWith("projects.md") ? PROJECTS() : null);
  const check = (projects) =>
    problemsOf(world({ desired: [["docs/desired/projects.md", projects]], before })).join("\n");
  assert.equal(
    check(PROJECTS().replace(`¶2\n`, `¶2\nAmended by: #31: a team may own a project too.\n`)),
    "",
  );
  assert.equal(
    check(PROJECTS().replace("From: brief", "Withdrawn by: #9: no longer asked for.\nFrom: brief")),
    "",
  );
  assert.match(check(PROJECTS().replace("set once", "set any time")), /PR-001 is on main: amend it/);
  assert.match(
    check(
      PROJECTS()
        .split("### PR-002")[0]
        .replace("¶2\n", `¶2; ${P} > Role in the product ¶3; ${P} > Role in the product ¶4\n`),
    ),
    /PR-002 is on main: withdraw it/,
  );
  const amended = PROJECTS().replace(`¶2\n`, `¶2\nAmended by: #31: a team may own a project too.\n`);
  const lost = problemsOf(
    world({ desired: [["docs/desired/projects.md", PROJECTS()]], before: () => amended }),
  ).join("\n");
  assert.match(lost, /PR-001 lost a change/);
});
