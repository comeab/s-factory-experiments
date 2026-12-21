import assert from "node:assert/strict";
import { test } from "node:test";
import {
  baseline,
  confirmed,
  field,
  filesIn,
  freshness,
  recordsFor,
  rewrittenFor,
} from "./issue-freshness.mjs";
import { headingsOf, parseDecisionLog, parseRegistry } from "./sources.mjs";

const NOW = Date.parse("2026-12-20T12:00:00Z");
const issue = (fields) => ({
  number: 7,
  state: "OPEN",
  body: "Export the report.",
  createdAt: "2026-12-10T09:00:00Z",
  lastEditedAt: null,
  comments: [],
  pulls: [],
  ...fields,
});
const check = (fields, around = {}) =>
  freshness(issue(fields), {
    now: NOW,
    issues: new Map(),
    records: [],
    files: [],
    changed: () => 0,
    ...around,
  });
const other = (fields) => ({
  title: "Other",
  closedAt: "2026-12-12T00:00:00Z",
  reason: "COMPLETED",
  labels: [],
  kind: "issue",
  ...fields,
});
const comment = (body, createdAt, fields) => ({
  body,
  createdAt,
  author: "dev",
  url: "https://example.test/1",
  ...fields,
});

test("a recent issue that nothing touched is fresh", () => {
  assert.deepEqual(check({}).stale, []);
});

test("a comment left out of the text needs a look, unless the edit came with it", () => {
  const late = [comment("**Decided:** A5, @lead.", "2026-12-15T09:00:00Z")];
  assert.match(
    check({ comments: late }).stale[0],
    /^dev commented on 2026-12-15.*«Decided: A5, lead\.»/,
  );
  assert.equal(check({ comments: late, lastEditedAt: "2026-12-15T08:50:00Z" }).fresh, true);
  assert.equal(check({ comments: [{ ...late[0], bot: true }] }).fresh, true);
  assert.equal(check({ comments: [comment("<!-- factory -->", late[0].createdAt)] }).fresh, true);
});

test("what an issue cites makes it stale when it is decided or dropped, not when it is done", () => {
  const about = (fields) => check({ body: "See #9." }, { issues: new Map([[9, other(fields)]]) });
  assert.match(about({ labels: ["decision"] }).stale[0], /a decision it cites closed: #9/);
  assert.match(about({ reason: "NOT_PLANNED" }).stale[0], /dropped: #9/);
  const before = { reason: "NOT_PLANNED", closedAt: "2026-12-01T00:00:00Z" };
  assert.match(about(before).stale[0], /dropped: #9/, "the edit after it may have missed it");
  const body = confirmed("See #9.", new Date("2026-12-10T09:00:00Z"), "abcdef123");
  assert.equal(check({ body }, { issues: new Map([[9, other(before)]]) }).fresh, true);
  assert.deepEqual(about({}).stale, []);
  assert.match(about({}).moved[0], /done since: #9/);
  assert.equal(about({ closedAt: "2026-12-01T00:00:00Z" }).moved.length, 0);
});

test("a decision the issue never mentions is found by what both are about", () => {
  const records = [{ number: 9, why: "«Role»" }];
  const issues = new Map([[9, other({ labels: ["decision"] })]]);
  assert.match(check({}, { records, issues }).stale[0], /does not mention closed, on «Role»: #9/);
  const chapter = [{ ...records[0], loose: true }];
  assert.match(check({}, { records: chapter, issues }).moved[0], /decided since, in «Role»: #9/);
});

test("a merged pull request named after the issue says that it may be built", () => {
  const pull = (title) => ({ number: 5, title, mergedAt: "2026-12-13T00:00:00Z" });
  assert.match(check({ pulls: [pull("feat: print (#7)")] }).stale[0], /built already: #5/);
  assert.deepEqual(check({ pulls: [pull("feat: print (#70)")] }).stale, []);
});

test("code that moved is told, and does not make the issue stale by itself", () => {
  const files = ["server/src/Report.cs"];
  const { fresh, moved } = check(
    { body: "In `Report.cs` and `Gone.tsx`." },
    { files, changed: () => 3 },
  );
  assert.equal(fresh, true);
  assert.match(moved.join("\n"), /changed since.*Report\.cs\nno file has this name on main: Gone/);
  assert.deepEqual(filesIn("`src/a.ts:12`, b.test.mjs, e.g. none"), ["src/a.ts", "b.test.mjs"]);
});

test("an issue nobody looked at for a sprint needs a look, until someone confirms it", () => {
  const old = issue({ createdAt: "2026-11-01T00:00:00Z" });
  assert.match(check(old).stale[0], /for 49 days/);
  const body = confirmed(old.body, new Date("2026-12-19T10:05:00Z"), "abcdef123");
  assert.ok(body.endsWith("\nChecked on 2026-12-19 10:05 UTC, abcdef123.\n"));
  assert.equal(check({ ...old, body }).fresh, true);
  const again = confirmed(body, new Date("2026-12-20T11:00:00Z"), "123456789");
  assert.equal(again.match(/Checked on/g).length, 1);
  assert.equal(baseline({ body: again }).at, "2026-12-20T11:00:59Z");
});

test("reads an issue's fields, and the decisions on what it cites", () => {
  const body = `### Registry item

\`projects\`

### Registry part

Owner

### Source references

- Projects > Role (l.3)

### Decisions

#20
`;
  assert.equal(field(body, "Registry part"), "Owner");
  const sources = {
    headings: headingsOf("# Brief\n## Projects\n### Role\nThe owner follows.\n", "brief"),
    rows: parseDecisionLog(
      "| Question | Where | Answer | Status |\n| When? (l.4) | — | x | **Answered** — #11, replaces #10 |\n| Who? | — | x | **Answered** — #21, changes #20 |\n",
    ),
    items: parseRegistry(
      "items:\n  - id: projects\n    parts:\n      - name: Owner\n        decisions: [12]\n      - name: Other\n        decisions: [13]\n",
    ),
  };
  assert.deepEqual(recordsFor(body, sources), [
    { number: 11, why: "«Projects > Role»", loose: false },
    { number: 21, why: "an answer that also cites #20", loose: true },
    { number: 20, why: "an answer that also cites #20", loose: true },
    { number: 12, why: "«Owner»", loose: false },
  ]);
});

test("a change to the registry or the spec reaches the issues it is about", () => {
  const body = [
    "### Registry item\n\n`projects`",
    "### Registry part\n\nOwner",
    "### Source references\n\n- Projects > Role",
  ].join("\n\n");
  const record = (state, spec, scope = "now") => ({
    items: parseRegistry(
      `items:\n  - id: projects\n    scope: ${scope}\n    parts:\n      - name: Owner\n        state: ${state}\n      - name: Other\n        state: ready\n`,
    ),
    specs: new Map([["projects", spec]]),
  });
  const rule = (name, words, from, tests = "A.B") =>
    `### Requirement: ${name}\n\n${words}\n\nSource: ${from}\nProofs: ${tests}\n\n`;
  const about = (before, after) => rewrittenFor({ number: 7, body }, before, after);
  const old =
    rule("One owner", "There is one.", "Projects > Role") + rule("Colour", "Blue.", "Projects > Looks");

  const same = old.replace("Proofs: A.B", "Proofs: A.C");
  assert.deepEqual(about(record("ready", old), record("ready", same)), { stale: [], moved: [] });
  assert.match(
    about(record("provisional", old), record("ready", old)).stale[0],
    /«Owner» from `provisional` to `ready`/,
  );
  assert.match(
    about(record("ready", old), record("ready", old, "later")).stale[0],
    /`projects` from `now` to `later`/,
  );
  const changed = old.replace("There is one.", "There are two.").replace("Blue", "Green");
  const { stale, moved } = about(
    record("ready", old),
    record("ready", changed + rule("New", "Yes.", "#7")),
  );
  assert.deepEqual(stale, [
    "the spec of `projects` rewrote «One owner»",
    "the spec of `projects` gained «New»",
  ]);
  assert.deepEqual(moved, ["the spec of `projects` rewrote «Colour»"]);
  assert.deepEqual(about(record("ready", ""), record("ready", old)), { stale: [], moved: [] });
});

test("age alone is told apart from evidence", () => {
  const old = { createdAt: "2026-11-01T00:00:00Z" };
  assert.equal(check(old).aged, true);
  const late = [comment("Use A5.", "2026-12-15T09:00:00Z")];
  assert.equal(check({ ...old, comments: late }).aged, false);
});

test("an architecture decision accepted since is told, and one that names the issue makes it stale", () => {
  const record = (fields) => ({
    path: "docs/adr/0007-carts.md",
    title: "Carts live on the server",
    status: "Accepted",
    issues: [],
    at: "2026-12-15T00:00:00.000Z",
    ...fields,
  });
  const told = check({}, { decisions: [record({}), record({ at: "2026-12-01T00:00:00.000Z" }), record({ status: "Proposed" })] });
  assert.equal(told.fresh, true);
  assert.deepEqual(told.moved, ["an architecture decision was accepted since: Carts live on the server (docs/adr/0007-carts.md)"]);
  const named = check({}, { decisions: [record({ issues: [7] })] });
  assert.equal(named.fresh, false);
  assert.match(named.stale[0], /^an architecture decision that names it was accepted since/);
});
