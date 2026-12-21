// What the project knows about itself: its decision records, its boundaries and the lessons log, and
// how the gate holds a branch to them.
import assert from "node:assert/strict";
import { test } from "node:test";
import { configure } from "./config.mjs";
import { protectedPaths, recordMissing, report } from "./gate.mjs";
import {
  adrsIn,
  brokenImports,
  brokenLine,
  decideLesson,
  globToRegExp,
  lessonsOf,
  markLesson,
  nextAdr,
  parseAdr,
  parseBoundaries,
  parseLessons,
  pendingLessons,
  rewrittenAdrs,
} from "./knowledge.mjs";

configure({
  knowledge: {
    adrs: "docs/adr",
    glossary: "docs/glossary.md",
    boundaries: "docs/boundaries.md",
    lessons: "docs/factory-lessons.md",
  },
});

const ADRS = {
  "docs/adr/0001-record-decisions.md": "# 1. Record architecture decisions\n\nStatus: Accepted\n\nWe keep ADRs.\n",
  "docs/adr/0002-carts-in-local-storage.md":
    "# ADR-0002: Carts in local storage\n\n## Status\n\nSuperseded by ADR-0003\n\nFor #88.\n",
  "docs/adr/0003-carts-on-the-server.md": "# 3. Carts on the server\n\n**Status:** accepted\n\nSee #120 and #160.\n",
  "docs/adr/README.md": "# Decisions\n\nStatus: Accepted\n",
  "docs/adr/template.md": "# N. Title\n",
};

test("decision records read with their number, title, status and the issues they cite", () => {
  const records = adrsIn(Object.keys(ADRS), (path) => ADRS[path]);
  assert.deepEqual(
    records.map(({ number, title, status, issues }) => [number, title, status, issues]),
    [
      [1, "Record architecture decisions", "Accepted", []],
      [2, "Carts in local storage", "Superseded", [88]],
      [3, "Carts on the server", "Accepted", [120, 160]],
    ],
  );
  assert.equal(records[1].supersededBy, "0003");
  assert.equal(parseAdr("docs/adr/x.md", "# A thought\n").status, "Proposed");
  assert.equal(nextAdr(records, "Saved carts: merge on sign-in!"), "docs/adr/0004-saved-carts-merge-on-sign-in.md");
  assert.equal(nextAdr([], "First"), "docs/adr/0001-first.md");
});

test("a branch may add a record, and mark an old one superseded, but not rewrite what it decided", () => {
  const lines = {
    "docs/adr/0002-carts-in-local-storage.md": ["## Status", "Superseded by ADR-0004", "Status: Accepted"],
    "docs/adr/0003-carts-on-the-server.md": ["We keep carts in Redis.", "We keep carts in Postgres."],
  };
  const changes = [
    { status: "A", path: "docs/adr/0004-saved-carts.md" },
    { status: "M", path: "docs/adr/0002-carts-in-local-storage.md" },
    { status: "M", path: "docs/adr/0003-carts-on-the-server.md" },
    { status: "D", path: "docs/adr/0001-record-decisions.md" },
    { status: "M", path: "src/a.ts" },
  ];
  // "## Status" is a heading of the status, and changes nothing decided.
  assert.deepEqual(rewrittenAdrs(changes, (path) => lines[path].filter((line) => line !== "## Status")), [
    "docs/adr/0003-carts-on-the-server.md",
    "docs/adr/0001-record-decisions.md",
  ]);
  assert.equal(recordMissing(true, changes), false);
  assert.equal(recordMissing(true, changes.slice(1)), true);
  assert.equal(recordMissing(false, []), false);
});

const BOUNDARIES = `# Boundaries

| Files | May not import | Why |
| --- | --- | --- |
| \`web/**\` | \`api/**\`, \`pg\` | the web app reaches the API over HTTP alone |
| \`!src/pay/**\` | \`stripe\` | payments go through src/pay |
| \`src/domain/**\` | \`src/web/**\` | |
`;

test("boundaries read from a table, globs with ** and !", () => {
  const rules = parseBoundaries(BOUNDARIES);
  assert.deepEqual(
    rules.map(({ line, files, forbidden, why }) => [line, files, forbidden, why]),
    [
      [5, ["web/**"], ["api/**", "pg"], "the web app reaches the API over HTTP alone"],
      [6, ["!src/pay/**"], ["stripe"], "payments go through src/pay"],
      [7, ["src/domain/**"], ["src/web/**"], ""],
    ],
  );
  assert.ok(globToRegExp("web/**").test("web/src/a.ts"));
  assert.ok(globToRegExp("src/**/*.ts").test("src/a.ts"));
  assert.ok(globToRegExp("src/**/*.ts").test("src/x/y/a.ts"));
  assert.ok(!globToRegExp("src/*.ts").test("src/x/a.ts"));
  assert.ok(globToRegExp("@aws-sdk/*").test("@aws-sdk/client-s3"));
});

test("the gate finds the imports a branch adds that break a boundary, and only those", () => {
  const rules = parseBoundaries(BOUNDARIES);
  const now = {
    "web/src/Cart.tsx": 'import { db } from "../../api/src/db";\nimport { Pool } from "pg/lib";\nimport x from "./x";',
    "src/shop/checkout.ts": 'import Stripe from "stripe";\nimport { charge } from "../pay/card";',
    "src/pay/card.ts": 'import Stripe from "stripe";',
    "src/domain/order.ts": 'import { View } from "../web/View";',
    "web/src/Cart.test.tsx": 'import { db } from "../../api/src/db";',
  };
  const files = new Set([...Object.keys(now), "api/src/db.ts", "web/src/x.ts", "src/web/View.tsx"]);
  const broken = brokenImports(
    [
      { status: "M", path: "web/src/Cart.tsx" },
      { status: "A", path: "src/shop/checkout.ts" },
      { status: "A", path: "src/pay/card.ts" },
      { status: "M", path: "src/domain/order.ts" },
      { status: "A", path: "web/src/Cart.test.tsx" },
    ],
    {
      files,
      rules,
      read: (path) => now[path],
      // The order already imported the view on main: not this branch's to answer for.
      before: (path) => (path === "src/domain/order.ts" ? now[path] : null),
      ignore: (path) => path.includes(".test."),
    },
  );
  assert.deepEqual(
    broken.map(({ file, line, specifier, target }) => [file, line, specifier, target]),
    [
      ["web/src/Cart.tsx", 1, "../../api/src/db", "api/src/db.ts"],
      ["web/src/Cart.tsx", 2, "pg/lib", null],
      ["src/shop/checkout.ts", 1, "stripe", null],
    ],
  );
  assert.equal(
    brokenLine(broken[0]),
    "`web/src/Cart.tsx:1` imports `api/src/db.ts`: `web/**` may not import `api/**`, `pg`, as the web app reaches the API over HTTP alone (docs/boundaries.md:5)",
  );
  assert.deepEqual(brokenImports([{ status: "M", path: "web/a.ts" }], { files, rules: [], read: () => "" }), []);
});

test("the boundaries and the lessons are no branch's to change, and the gate fails on a broken import", () => {
  const changed = ["docs/boundaries.md", "docs/factory-lessons.md", "docs/glossary.md", "docs/adr/0009-x.md"];
  assert.deepEqual(protectedPaths(changed), ["docs/boundaries.md", "docs/factory-lessons.md"]);
  // A rule can be challenged: once the developer approved the record that changes it, the branch may.
  assert.deepEqual(protectedPaths(changed, { recordApproved: true }), ["docs/factory-lessons.md"]);
  const clean = { commit: "c", surfaces: [], conflicts: [], guarded: [], tests: [], results: [] };
  assert.ok(report(clean).startsWith("GATE: PASS"));
  const broken = report({ ...clean, broken: ["`web/a.ts:1` imports `api/b.ts`"] });
  assert.ok(broken.startsWith("GATE: FAIL"));
  assert.match(broken, /## Imports that break a boundary\n\nThe branch adds these, and docs\/boundaries\.md forbids them/);
  const unrecorded = report({ ...clean, unrecorded: true });
  assert.ok(unrecorded.startsWith("GATE: FAIL"));
  assert.match(unrecorded, /## Decision record missing[\s\S]*docs\/adr\//);
});

const PERFORMANCE = `LESSONS: 2

## In short

Fine.

## Lessons

1. The planner named \`src/old/pattern.ts\` as the pattern to follow; it was removed in March. Check
   that a named pattern exists, in plan.md's check.
2. The gate ran e2e for a change to a README. Same as L-001.

## Other

3. Not a lesson.
`;

test("the analyst's lessons wait for the developer, who logs, joins or rejects each", () => {
  const lessons = lessonsOf(PERFORMANCE);
  assert.deepEqual(
    lessons.map(({ n, title, same }) => [n, title, same]),
    [
      [1, "The planner named src/old/pattern.ts as the pattern to follow", null],
      [2, "The gate ran e2e for a change to a README", "L-001"],
    ],
  );
  assert.match(lessons[0].text, /Check\nthat a named pattern exists/);

  const first = decideLesson("", { issue: 127, lesson: { n: 1, text: "The gate ran e2e for docs.", title: "The gate ran e2e for docs" } }, "accept");
  assert.match(first, /^# Lessons for the factory\n/);
  assert.match(first, /## L-001 The gate ran e2e for docs\n\nStatus: accepted\nFrom: #127 lesson 1\n\nThe gate ran e2e for docs\.\n$/);

  let log = decideLesson(first, { issue: 141, lesson: lessons[1] }, "same");
  assert.deepEqual(parseLessons(log)[0].from, ["#127 lesson 1", "#141 lesson 2"]);
  assert.throws(() => decideLesson(log, { issue: 141, lesson: lessons[1] }, "accept"), /decided already/);
  assert.throws(() => decideLesson(log, { issue: 141, lesson: lessons[0] }, "reject"), /say why/);
  log = decideLesson(log, { issue: 141, lesson: lessons[0] }, "reject", "the planner reads main, where it exists");
  const [, second] = parseLessons(log);
  assert.deepEqual([second.id, second.status, second.why], ["L-002", "rejected", "the planner reads main, where it exists"]);

  log = markLesson(log, "L-001", "applied");
  assert.equal(parseLessons(log)[0].status, "applied");
  assert.throws(() => markLesson(log, "L-009", "applied"), /no L-009/);
  // Read back, the log is the same log.
  assert.equal(decideLesson(log, { issue: 200, lesson: { n: 1, text: "x", title: "x" } }, "accept").split("## L-003")[0], log.replace(/\n$/, "\n\n"));

  assert.deepEqual(
    pendingLessons(
      [
        { issue: 141, title: "Export", performance: PERFORMANCE },
        { issue: 150, title: "Import", performance: PERFORMANCE },
      ],
      log,
    ).map(({ issue, lesson }) => `${issue}.${lesson.n}`),
    ["150.1", "150.2"],
  );
});
