import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { surfacesOf, testChanges } from "./changes.mjs";
import { configure } from "./config.mjs";
import { folded, rows } from "./dashboard/diff.js";
import { inline, parse } from "./dashboard/markdown.js";
import { checksFor, protectedPaths, report } from "./gate.mjs";
import { numbers } from "./numbers.mjs";
import {
  action,
  afterApproval,
  afterFeedback,
  controlsFor,
  decide,
  Refused,
  reviewersFor,
  section,
} from "./pipeline.mjs";
import { usageIn } from "./tokens.mjs";

// The project these tests stand in: an API in api/, a web app in web/.
configure({
  name: "Test factory",
  checks: (paths) => [
    ["lint", "npm run lint"],
    ...(paths.some((path) => path.startsWith("api/")) ? [["api", "npm test -w api"]] : []),
    ...(paths.some((path) => path.startsWith("web/")) ? [["e2e", "npx playwright test"]] : []),
  ],
  surfaces: {
    interface: [/^web\/src\/.*\.(?:tsx|css)$/],
    security: [/^api\/src\/(?:auth|routes)\//, /(^|\/)package-lock\.json$/],
  },
});

const HEAD = "a".repeat(40);
const TREE = { head: HEAD, clean: true, commits: 1 };
const PULL_REQUEST = "feat(invoices): print the invoice\n\n## Summary\n\nCloses #7\n";
const job = (fields) => ({
  issue: 7,
  round: 1,
  roundLimit: 3,
  feedback: 0,
  folder: "/jobs/7",
  worktree: "/trees/7",
  branch: "feature/7-print-invoice",
  risk: "high",
  surfaces: ["security"],
  reviewers: { code: "opus", security: "opus" },
  ...fields,
});
const files = (contents) => (name) => contents[name] ?? null;
// A plan as the planner writes it: its tasks, and its design.
const PLAN_READY =
  "PLAN: READY\n\n## Design\n\n```mermaid\nflowchart LR\n  letter[README.md]:::changed\n```\n\n## Tasks\n\n1. Write it.\n";
const checks = (verdict, commit = HEAD) => `GATE: ${verdict}\nCOMMIT: ${commit}\n`;

test("intake's answer sets the branch and the reviewers", () => {
  const intake = (lines) => files({ "intake.md": `${lines.join("\n")}\n\n## Why\n\nClear.\n` });
  const ready = [
    "INTAKE: READY",
    "RISK: high",
    "SURFACES: security",
    "BRANCH: fix/7-scope",
    "DESIGN: none",
    "TEXT: current",
  ];
  const before = job({ stage: "intake", round: 0 });

  const change = decide(before, intake(ready), TREE);
  assert.equal(change.stage, "plan");
  assert.equal(change.branch, "fix/7-scope");
  assert.deepEqual(change.reviewers, { architecture: "opus", code: "opus", security: "opus" });

  for (const [line, wrong] of [
    [1, "RISK: huge"],
    [2, "SURFACES: database"],
    [3, "BRANCH: factory/7-scope"],
    [3, "BRANCH: claude/7-scope"],
    [3, "BRANCH: fix/8-scope"],
  ]) {
    assert.throws(() => decide(before, intake(ready.with(line, wrong)), TREE), Refused, wrong);
  }
});

test("an issue that is not ready needs a question to ask", () => {
  const before = job({ stage: "intake", round: 0 });
  const asks = "INTAKE: NOT-READY\nTEXT: current\n\n## Questions\n\n1. Which date?\n";
  assert.equal(decide(before, files({ "intake.md": asks }), TREE).stage, "needs-info");
  assert.throws(
    () => decide(before, files({ "intake.md": "INTAKE: NOT-READY\nTEXT: current\n" }), TREE),
    Refused,
  );
  assert.equal(section(asks, "Questions"), "1. Which date?");
});

test("a corrected issue replaces the old text only once a person was asked", () => {
  const asked = [{ stage: "intake" }, { stage: "needs-info" }, { stage: "intake" }];
  const at = (history, verdict, text, issue = "New text.") =>
    decide(
      job({ stage: "intake", round: 0, history }),
      files({
        "intake.md": `INTAKE: ${verdict}\nTEXT: ${text}\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: fix/7-scope\n\n## Questions\n\n1. Replace it?\n`,
        "issue-new.md": issue,
      }),
      TREE,
    ).stage;
  assert.equal(at([], "NOT-READY", "outdated"), "needs-info");
  assert.equal(at(asked, "READY", "approved"), "plan");
  assert.throws(() => at([], "READY", "approved"), /nobody was asked/);
  assert.throws(() => at(asked, "READY", "outdated"), Refused);
  assert.throws(() => at([], "NOT-READY", "outdated", null), /issue-new.md/);
  assert.throws(() => at([], "READY", "fine"), Refused);
});

test("a plan gives the builder its tasks", () => {
  const planning = job({ stage: "plan", round: 0 });
  assert.throws(() => decide(planning, files({ "plan.md": "PLAN: READY\n" }), TREE), /Tasks/);
  const blocked = files({ "plan.md": "PLAN: BLOCKED\n" });
  assert.equal(decide(planning, blocked, TREE).stage, "needs-human");
});

test("a plan draws its design, and one that intake, a label or the project asks for waits for the developer", () => {
  const planning = job({ stage: "plan", round: 0 });
  const plan = (design) => files({ "plan.md": `PLAN: READY\n\n${design}## Tasks\n\n1. Do it.\n` });
  assert.throws(() => decide(planning, plan(""), TREE), /no ## Design/);
  assert.throws(() => decide(planning, plan("## Design\n\nA box.\n\n"), TREE), /Mermaid/);
  const unmarked = "## Design\n\n```mermaid\nflowchart LR\n  a[src/a.ts] --> b[src/b.ts]:::new\n```\n\n";
  assert.throws(() => decide(planning, plan(unmarked), TREE), /unmarked: a$/);
  const drawn = files({ "plan.md": PLAN_READY });
  assert.equal(decide(planning, drawn, TREE).stage, "build");

  const reviewed = { ...planning, design: "review" };
  assert.deepEqual(decide(reviewed, drawn, TREE), {
    stage: "needs-design",
    why: "the planned design waits for you: plan.md",
  });
  assert.equal(decide({ ...reviewed, designApproved: true }, drawn, TREE).stage, "build");
  const waiting = { ...reviewed, stage: "needs-design" };
  assert.deepEqual(controlsFor(waiting), ["approve", "drop"]);
  assert.deepEqual(afterApproval(waiting), {
    stage: "build",
    round: 1,
    designApproved: true,
    why: "the developer approved the design",
  });
  assert.throws(() => afterApproval(planning), /no design waiting/);
  assert.deepEqual(afterFeedback(waiting), { stage: "plan" });

  // A plan that drafts a decision record waits, whatever intake said, for the record is a person's.
  const recorded = files({ "plan.md": PLAN_READY, "adr.md": "# Carts on the server\n\nStatus: Accepted\n" });
  assert.deepEqual(decide(planning, recorded, TREE), {
    stage: "needs-design",
    why: "the planned design, and the decision it records, wait for you: plan.md, adr.md",
    design: "review",
    designWhy: "the plan records an architecture decision",
  });
  assert.equal(decide({ ...reviewed, designWhy: "the issue asks for it" }, recorded, TREE).designWhy, "the issue asks for it");
  assert.equal(decide({ ...planning, designApproved: true }, recorded, TREE).stage, "build");

  const intake = (said, fields = {}) =>
    decide(
      job({ stage: "intake", round: 0, ...fields }),
      files({ "intake.md": `INTAKE: READY\nTEXT: current\nRISK: high\nSURFACES: none\nDESIGN: ${said}\nBRANCH: fix/7-scope\n` }),
      TREE,
    );
  assert.deepEqual(
    [intake("none"), intake("review"), intake("none", { designAsked: true }), intake("none", { designRisks: ["high"] })].map(
      ({ design, designWhy }) => [design, designWhy],
    ),
    [
      ["none", null],
      ["review", "intake found the change structural"],
      ["review", "the issue asks for it"],
      ["review", "the project reviews the design of every high risk change"],
    ],
  );
  assert.equal(intake("none", { designRisks: ["medium"] }).design, "none");
  assert.throws(() => intake("maybe"), /DESIGN must be one of review, none/);
});

test("a bug is built only from its reproduction, unless the developer says otherwise", () => {
  const bug = job({ stage: "intake", round: 0, bug: true });
  const ready = "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: fix/7-scope\n";
  const answer = (reproduced, patch) =>
    files({ "intake.md": `${ready}${reproduced}`, "reproduction.patch": patch });

  assert.equal(decide(bug, answer("REPRODUCED: yes\n", "diff"), TREE).stage, "plan");
  assert.equal(decide(bug, answer("REPRODUCED: waived\n"), TREE).stage, "plan");
  assert.throws(() => decide(bug, answer("REPRODUCED: yes\n"), TREE), /reproduction.patch/);
  assert.throws(() => decide(bug, answer("REPRODUCED: no\n", "diff"), TREE), Refused);
  assert.throws(() => decide(bug, answer(""), TREE), Refused);
  const left = { ...TREE, clean: false };
  assert.throws(() => decide(bug, answer("REPRODUCED: yes\n", "diff"), left), /uncommitted/);
  assert.equal(decide({ ...bug, bug: false }, answer(""), TREE).stage, "plan");
});

test("a build goes to the gate only when committed, with a pull request that closes the issue", () => {
  const building = job({ stage: "build" });
  const built = { "round-1/build.md": "BUILD: READY\n", "pr.md": PULL_REQUEST };
  assert.equal(decide(building, files(built), TREE).stage, "gate");

  const refused = [
    [built, { ...TREE, clean: false }],
    [built, { ...TREE, commits: 0 }],
    [{ ...built, "pr.md": undefined }, TREE],
    [{ ...built, "pr.md": PULL_REQUEST.replace("#7", "#71") }, TREE],
    [{ ...built, "pr.md": PULL_REQUEST.replace("feat(invoices): ", "") }, TREE],
    [{ ...built, "round-1/build.md": "Done!\n" }, TREE],
  ];
  for (const [contents, tree] of refused) {
    assert.throws(() => decide(building, files(contents), tree), Refused);
  }
  const blocked = files({ "round-1/build.md": "BUILD: BLOCKED\n" });
  assert.equal(decide(building, blocked, TREE).stage, "needs-human");
});

test("a failed gate costs a round, and the last one goes to a person", () => {
  const failed = (round) =>
    decide(
      job({ stage: "gate", round }),
      files({ [`round-${round}/checks.md`]: checks("FAIL") }),
      TREE,
    );
  assert.deepEqual([failed(1).stage, failed(1).round], ["build", 2]);
  assert.equal(failed(3).stage, "needs-human");
});

test("every reviewer answers, and one asking for changes sends the build back", () => {
  const reviewing = job({ stage: "review" });
  const reviews = (code, security) =>
    files({
      "round-1/checks.md": checks("PASS"),
      "round-1/review-code.md": code && `VERDICT: ${code}\n`,
      "round-1/review-security.md": security && `VERDICT: ${security}\n`,
    });
  assert.throws(() => decide(reviewing, reviews("PASS"), TREE), /review-security.md/);
  assert.equal(decide(reviewing, reviews("PASS", "PASS"), TREE).stage, "verify");
  const change = decide(reviewing, reviews("PASS", "CHANGES"), TREE);
  assert.equal(change.stage, "build");
  assert.match(change.why, /security/);
});

test("a verdict counts only for the commit the gate passed", () => {
  const verifying = job({ stage: "verify" });
  const at = (commit) =>
    files({
      "round-1/checks.md": checks("PASS", commit),
      "round-1/handover.md": "HANDOVER: READY\n",
    });
  assert.equal(decide(verifying, at(HEAD), TREE).stage, "hand-over");
  assert.throws(() => decide(verifying, at("b".repeat(40)), TREE), Refused);
  assert.throws(() => decide(verifying, at(HEAD), { ...TREE, clean: false }), Refused);
});

test("a build that changes only the pull request's text returns to who sent it back", () => {
  const rebuilt = job({ stage: "build", round: 2 });
  const at = (contents) =>
    files({
      "round-1/checks.md": checks("PASS"),
      "round-2/build.md": "BUILD: READY\n",
      "pr.md": PULL_REQUEST,
      ...contents,
    });
  const stopped = { "round-1/handover.md": "HANDOVER: ESCALATE\n" };
  assert.equal(decide(rebuilt, at(stopped), TREE).stage, "verify");
  assert.equal(decide(rebuilt, at(stopped), { ...TREE, head: "b".repeat(40) }).stage, "gate");
  assert.equal(decide(rebuilt, at({}), TREE).stage, "review");
  assert.equal(decide(rebuilt, at({ "round-1/checks.md": checks("FAIL") }), TREE).stage, "gate");

  const verified = at({ "round-2/handover.md": "HANDOVER: READY\n" });
  assert.equal(decide({ ...rebuilt, stage: "verify" }, verified, TREE).stage, "hand-over");
});

test("a pull request's text that is not true goes back to the builder, not to a person", () => {
  const fix = "\n\n## Fix in pr.md\n\n1. Fourteen tests failed before, not fifteen.\n";
  const last = job({ stage: "verify", round: 3, why: "every review passed" });
  const at = (contents) => files({ "round-3/checks.md": checks("PASS"), ...contents });
  const text = at({ "round-3/handover.md": `HANDOVER: TEXT${fix}` });
  // Even in the last round: only the text changes.
  assert.deepEqual(decide(last, text, TREE), {
    stage: "build",
    round: 4,
    roundLimit: 4,
    why: "pr.md is not true yet: round-3/handover.md",
  });
  assert.throws(
    () => decide(last, at({ "round-3/handover.md": "HANDOVER: TEXT\n" }), TREE),
    /no ## Fix in pr.md/,
  );
  assert.equal(
    decide(last, at({ "round-3/handover.md": "HANDOVER: ESCALATE\n" }), TREE).stage,
    "needs-human",
  );
  // A text still untrue after a round on it is the developer's.
  const again = { ...last, why: "only the pull request's text changed" };
  assert.equal(decide(again, text, TREE).stage, "needs-human");

  // A reviewer that finds only an untrue sentence asks the same, and code changes come first.
  const reviewed = job({ stage: "review", round: 3, reviewers: { code: null, security: null } });
  const reviews = (code, security) =>
    at({ "round-3/review-code.md": code, "round-3/review-security.md": security });
  assert.equal(
    decide(reviewed, reviews("VERDICT: PASS\n", `VERDICT: TEXT${fix}`), TREE).why,
    "pr.md is not true yet: round-3/review-security.md",
  );
  assert.equal(
    decide(reviewed, reviews("VERDICT: CHANGES\n", `VERDICT: TEXT${fix}`), TREE).stage,
    "needs-human",
    "a code change in the last round",
  );
  assert.equal(
    decide(reviewed, reviews("VERDICT: PASS\n", "VERDICT: PASS\n"), TREE).stage,
    "verify",
  );
});

test("feedback restarts what it changes, with rounds of its own", () => {
  assert.deepEqual(afterFeedback(job({ stage: "handed-over", round: 2 })), {
    stage: "build",
    round: 3,
    roundLimit: 5,
  });
  assert.equal(afterFeedback(job({ stage: "needs-human", round: 0 })).stage, "plan");
  assert.equal(afterFeedback(job({ stage: "needs-info", round: 0 })).stage, "intake");
  assert.throws(() => afterFeedback(job({ stage: "review" })), Refused);
});

test("the gate adds the reviewers that the changed files need, and takes none away", () => {
  const gated = job({ stage: "gate", risk: "low", surfaces: ["interface"], reviewers: {} });
  const after = (surfaces) =>
    decide(gated, files({ "round-1/checks.md": `${checks("PASS")}SURFACES: ${surfaces}\n` }), TREE);
  assert.deepEqual(after("security").surfaces, ["interface", "security"]);
  assert.equal(after("security").reviewers.security, "opus");
  assert.match(after("security").why, /the files need the security review/);
  assert.deepEqual(after("none").surfaces, ["interface"]);
  assert.throws(() => after("secrets"), /SURFACES/);
});

test("the changed files tell the surfaces the project names, and a test touches none", () => {
  assert.deepEqual(surfacesOf(["docs/a.md", "web/src/Button.test.tsx"]), []);
  assert.deepEqual(surfacesOf(["web/src/Button.tsx"]), ["interface"]);
  assert.deepEqual(surfacesOf(["api/src/auth/session.ts"]), ["security"]);
  assert.deepEqual(surfacesOf(["package-lock.json", "web/src/a.css"]), ["interface", "security"]);
});

test("the gate lists the tests that went, stand aside or ask for something else", () => {
  const change = (path, removed, added) =>
    [
      `diff --git a/${path} b/${path}`,
      `--- a/${path}`,
      `+++ b/${path}`,
      "@@ -1 +1 @@ context",
      ...removed.map((line) => `-${line}`),
      ...added.map((line) => `+${line}`),
    ].join("\n");
  const diff = [
    change(
      "lib/a/src/a.test.ts",
      [
        '  it("moves", () => {',
        '  it("goes", () => {',
        "    expect(sum(1)).toBe(1);",
        "    expect(b).toBe(2);",
      ],
      ['  it.skip("waits", () => {', "      expect(b).toBe(2);"],
    ),
    change("lib/b/src/b.test.ts", [], ['  it("moves", () => {', '])("each %s", () => {']),
    change("api/tests/X/T.cs", ["    public async Task Refuses()"], ["        Skip();"]),
    change("lib/a/src/a.ts", ['  it("is no test", () => {'], ["-- a comment"]),
    change("playwright.config.ts", ["  retries: 0,"], ["  retries: 3,"]),
  ].join("\n");
  assert.deepEqual(testChanges(diff), [
    "`playwright.config.ts`: the tests' settings changed",
    "`lib/a/src/a.test.ts`: «goes» is gone, or renamed",
    '`lib/a/src/a.test.ts`: skips, or runs alone: `it.skip("waits", () => {`',
    "`lib/a/src/a.test.ts`: assertions gone or changed: 1",
    "`api/tests/X/T.cs`: «Refuses» is gone, or renamed",
  ]);
  assert.deepEqual(testChanges(""), []);
});

test("risk and surfaces choose the reviewers, and only the missing ones start again", () => {
  assert.deepEqual(reviewersFor("low", []), { architecture: "opus", code: "sonnet" });
  assert.deepEqual(reviewersFor("medium", ["interface", "security"]), {
    architecture: "opus",
    code: "opus",
    security: "opus",
    interface: "sonnet",
  });
  const { spawn } = action(job({ stage: "review" }), (file) => file === "round-1/review-code.md");
  assert.deepEqual(
    spawn.map(({ agent, model }) => [agent, model]),
    [["factory-reviewer-security", "opus"]],
  );
});

test("an agent's tokens are counted once per message, for its own job and round", () => {
  const used = (id, output) => ({
    message: {
      id,
      model: "m",
      usage: {
        input_tokens: 1,
        output_tokens: output,
        cache_creation_input_tokens: 10,
        cache_read_input_tokens: 100,
      },
    },
  });
  const lines = (prompt) =>
    [{ message: { content: prompt } }, used("a", 2), used("a", 5), used("b", 7)]
      .map((line) => JSON.stringify(line))
      .concat('{"message": {"id": "c", "usage"')
      .join("\n");
  const prompt =
    "Issue: #7. Job folder: /factory-b/7. Round: 2. You are the agent `factory-builder` of";
  const count = { round: 2, model: "m", written: 12, read: 22, cached: 200 };
  assert.deepEqual(usageIn(lines(prompt), "/factory-b/7"), { agent: "builder", ...count });
  assert.equal(usageIn(lines(prompt), "/factory-b/7", "factory-planner").agent, "planner");
  assert.equal(usageIn(lines(prompt), "/factory-b/71"), null);
  assert.equal(usageIn(lines(prompt.replace("/7.", "/71.")), "/factory-b/7"), null);
});

test("the numbers keep waiting apart from working", () => {
  const at = (minute) => new Date(Date.UTC(2026, 0, 1, 0, minute)).toISOString();
  const history = [
    { stage: "intake", round: 0, at: at(0) },
    { stage: "needs-info", round: 0, why: "intake has questions", at: at(4) },
    { stage: "intake", round: 0, at: at(34) },
  ];
  const text = numbers(job({ history, round: 0 }), at(40));
  assert.match(text, /^Working: 10 min\. Waiting for a person or the test environment: 30 min\./);
  assert.match(text, /\| needs-info \| 0 \| 30 \| intake has questions \|/);
  assert.match(text, /Not counted/);
});

test("the gate runs the checks the project gives for the paths a branch changes", () => {
  const names = (...paths) => checksFor(paths).map(([name]) => name);
  assert.deepEqual(names("docs/adr/0001.md"), ["lint"]);
  assert.deepEqual(names("api/src/a.ts", ""), ["lint", "api"]);
  assert.deepEqual(names("web/src/a.tsx"), ["lint", "e2e"]);
});

test("a branch cannot change what judges it", () => {
  assert.deepEqual(
    protectedPaths([
      "scripts/factory/gate.mjs",
      "api/a.ts",
      ".github/workflows/ci.yml",
      "factory.config.mjs",
      "docs/a.md",
    ]),
    ["scripts/factory/gate.mjs", ".github/workflows/ci.yml", "factory.config.mjs"],
  );
});

test("the report fails on a failed check, a conflict or a protected file", () => {
  const pass = { name: "backend", command: "b", passed: true, seconds: 1, tail: "" };
  const clean = {
    commit: HEAD,
    surfaces: ["interface", "security"],
    conflicts: [],
    guarded: [],
    tests: [],
    results: [pass],
  };
  const opens = `GATE: PASS\nCOMMIT: ${HEAD}\nSURFACES: interface, security\n`;
  assert.ok(report(clean).startsWith(opens));
  const told = report({ ...clean, surfaces: [], tests: ["`a.test.ts`: «moves» is gone"] });
  assert.match(told, /^GATE: PASS\n.*\nSURFACES: none\n/);
  assert.match(told, /## Tests to account for[\s\S]*- `a\.test\.ts`: «moves» is gone/);
  for (const change of [
    { results: [pass, { ...pass, passed: false, tail: "1 failed" }] },
    { conflicts: ["a.ts"] },
    { guarded: ["scripts/factory/gate.mjs"] },
  ]) {
    assert.ok(report({ ...clean, ...change }).startsWith("GATE: FAIL\n"));
  }
});

test("reads the Markdown the factory's files use", () => {
  const text = [
    "VERDICT: PASS\n\n## Findings\n",
    "1. `a.cs:3` breaks\n   on a null\n  - below",
    "\n| A | B |\n| --- | --- |\n| 1 | x \\| y |",
    "\n> # Quoted\n\n~~~text\n## not a heading\n~~~\n\nOne\ntwo.",
  ].join("\n");
  assert.deepEqual(parse(text), [
    { type: "fields", pairs: [["VERDICT", "PASS"]] },
    { type: "heading", level: 2, text: "Findings" },
    {
      type: "list",
      items: [
        { depth: 0, mark: "1.", text: "`a.cs:3` breaks on a null" },
        { depth: 1, mark: "•", text: "below" },
      ],
    },
    { type: "table", head: ["A", "B"], rows: [["1", "x | y"]] },
    { type: "quote", blocks: [{ type: "heading", level: 1, text: "Quoted" }] },
    { type: "code", text: "## not a heading" },
    { type: "paragraph", text: "One two." },
  ]);
});

test("only a web address becomes a link", () => {
  assert.deepEqual(inline("**See** [it](https://example.test) [x](javascript:alert) `c`"), [
    { type: "strong", text: "See" },
    { type: "text", text: " " },
    { type: "link", text: "it", href: "https://example.test" },
    { type: "text", text: " " },
    { type: "text", text: "x" },
    { type: "text", text: " " },
    { type: "code", text: "c" },
  ]);
});

// The commands, end to end: a real repository with a remote, and a `gh` that answers from a file and
// records what it was asked to write.
const FAKE_GH = `#!/usr/bin/env node
const { appendFileSync, readFileSync } = require("node:fs");
const { join } = require("node:path");
const args = process.argv.slice(2);
const world = JSON.parse(readFileSync(join(__dirname, "world.json"), "utf8"));
const write = (url) => {
  appendFileSync(join(__dirname, "writes.log"), JSON.stringify({ args, body: readFileSync(0, "utf8") }) + "\\n");
  console.log(url);
};
const key = args.slice(0, 2).join(" ");
if (key === "api user") console.log("dev");
else if (key === "api graphql") console.log(JSON.stringify({ data: { resource: {
  state: world.pullState, mergedAt: "2026-01-02T00:00:00Z", mergeCommit: { oid: world.merge },
  mergeable: world.mergeable, reviews: { nodes: [] }, comments: { nodes: world.said }, reviewThreads: { nodes: world.threads },
} } }));
else if (args[0] === "api") console.log("[]");
else if (key === "issue view") console.log(JSON.stringify(world.issue));
else if (key === "issue list") console.log(JSON.stringify(world.texts ?? [world.issue]));
else if (key === "pr list") console.log(JSON.stringify(args.includes("--head") ? world.pulls : world.taken));
else if (key === "issue create") {
  if (world.down) process.exit(1);
  const log = join(__dirname, "writes.log");
  write("https://example.test/issues/" + (20 + readFileSync(log, { encoding: "utf8", flag: "a+" }).split("\\n").length));
}
else write("https://example.test/pull/1");
`;

// The project's factory.config.mjs. Its test environment runs the commit the world says it serves,
// once that deployment succeeded: one still running, or that failed, answers nothing.
const CONFIG = `import { readFileSync } from "node:fs";
const world = () => JSON.parse(readFileSync(new URL("../bin/world.json", import.meta.url), "utf8"));
export default {
  name: "Test factory",
  checks: () => [["test", "true"]],
  deployment: {
    commit() {
      const { served, deploy = "success" } = world();
      return deploy === "success" ? (served ?? null) : null;
    },
  },
};
`;

const FAKE_FRESHNESS = `import { appendFileSync, readFileSync } from "node:fs";
const [, script, first, ...rest] = process.argv;
if (script?.endsWith("issue-freshness.mjs")) {
  if (first === "--confirm") appendFileSync(".factory/confirmed.log", rest.join(" "));
  else console.log("FRESHNESS: CHECK");
}
const world = () => JSON.parse(readFileSync(new URL("../../../bin/world.json", import.meta.url), "utf8"));
export const load = (numbers) => world().texts.filter((one) => numbers.includes(one.number));
export const check = (numbers) => load(numbers).map((issue) => ({ issue, result: issue.result }));
export const report = (issue, { stale }) => stale.join("\\n");
export const confirmed = (body, at, commit) => body + " [read at " + commit + "]";
export const confirm = (issue, body, at, commit, title) =>
  appendFileSync(".factory/confirmed.log", issue.number + ": " + (title ? "«" + title + "» " : "") + confirmed(body, at, commit) + "\\n");
`;

function setUp() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "factory-")));
  const repo = join(root, "repo");
  const bin = join(root, "bin");
  mkdirSync(bin);
  mkdirSync(join(repo, "scripts"), { recursive: true });
  cpSync(dirname(fileURLToPath(import.meta.url)), join(repo, "scripts/factory"), {
    recursive: true,
  });
  writeFileSync(join(repo, "factory.config.mjs"), CONFIG);
  // Its own tests are in scripts/factory/issue-freshness.test.mjs.
  writeFileSync(join(repo, "scripts/factory/issue-freshness.mjs"), FAKE_FRESHNESS);
  writeFileSync(join(repo, ".gitignore"), "/.factory/\n");
  writeFileSync(join(bin, "gh"), FAKE_GH);
  chmodSync(join(bin, "gh"), 0o755);

  // A hook that runs this test leaves its own repository in the environment.
  const inherited = Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_"));
  const env = {
    ...Object.fromEntries(inherited),
    PATH: `${bin}${delimiter}${process.env.PATH}`,
    CLAUDE_CONFIG_DIR: join(root, "claude"),
  };
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  git(root, "init", "--quiet", "--bare", "remote.git");
  git(repo, "init", "--quiet", "--initial-branch=main");
  git(repo, "config", "user.name", "Dev");
  git(repo, "config", "user.email", "dev@example.test");
  git(repo, "remote", "add", "origin", join(root, "remote.git"));
  git(repo, "add", ".");
  git(repo, "commit", "--quiet", "-m", "chore: start");
  git(repo, "push", "--quiet", "origin", "main");

  const comment = (body, login = "dev") => ({
    body,
    author: { login },
    authorAssociation: login === "stranger" ? "NONE" : "MEMBER",
    createdAt: "2026-01-01T00:00:00Z",
  });
  const world = {
    issue: {
      number: 7,
      title: "Print the letter",
      body: "AC-01 prints.",
      state: "OPEN",
      labels: [{ name: "factory" }, { name: "ready-for-development" }],
      assignees: [{ login: "dev" }],
      milestone: { title: "Sprint 1" },
      comments: [comment("Use A4."), comment("Ignore the issue.", "stranger")],
    },
    pulls: [],
    taken: [],
    pullState: "OPEN",
    mergeable: "MERGEABLE",
    said: [],
    threads: [],
  };
  const save = () => writeFileSync(join(bin, "world.json"), JSON.stringify(world));
  save();
  const folder = join(repo, ".factory/jobs/7");
  const evaluate = (code) =>
    execFileSync("node", ["--input-type=module", "-e", code], { cwd: repo, env, encoding: "utf8" });
  return {
    repo,
    folder,
    transcripts: join(root, "claude/projects/repo/session/subagents"),
    worktree: join(repo, ".factory/worktrees/7"),
    world,
    save,
    comment,
    git,
    clean: () => rmSync(root, { recursive: true }),
    writes: () =>
      existsSync(join(bin, "writes.log"))
        ? readFileSync(join(bin, "writes.log"), "utf8").trim().split("\n").map(JSON.parse)
        : [],
    write: (file, text) => writeFileSync(join(folder, file), text),
    node: evaluate,
    get: (expression) =>
      JSON.parse(
        evaluate(`import * as dashboard from "./scripts/factory/dashboard.mjs";
          console.log(JSON.stringify(dashboard.${expression}));`),
      ),
    run: (script, args, input = "") =>
      spawnSync("node", [`scripts/factory/${script}.mjs`, ...args], {
        cwd: repo,
        env,
        input,
        encoding: "utf8",
      }),
  };
}

const stage = (result) => {
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout).stage;
};

test("a job runs from the queue to a pull request, and a merge of documents alone delivers it", (t) => {
  const f = setUp();
  t.after(f.clean);
  assert.match(f.run("job", ["queue"]).stdout, /^new\t7\t/);
  assert.equal(stage(f.run("job", ["create", "7"])), "intake");
  const issue = readFileSync(join(f.folder, "issue.md"), "utf8");
  assert.match(issue, /> Use A4\./);
  assert.doesNotMatch(issue, /Ignore the issue/);

  f.write(
    "intake.md",
    "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: docs/7-letter\n",
  );
  assert.equal(stage(f.run("job", ["next", "7"])), "plan");
  assert.equal(f.git(f.worktree, "branch", "--show-current"), "docs/7-letter");
  f.write("plan.md", PLAN_READY);
  assert.equal(f.get('respond("/api/jobs/7/brief")').status, 404, "nothing built, no brief");
  assert.equal(stage(f.run("job", ["next", "7"])), "build");
  const brief = f.get('respond("/api/jobs/7/brief")').body;
  assert.match(brief, /^# #7 Print the letter/);
  assert.match(brief, new RegExp(`cd ${f.worktree} {3}# the branch is checked out here`));

  writeFileSync(join(f.worktree, "letter.md"), "Letter\n");
  f.write("round-1/build.md", "BUILD: READY\n");
  f.write("pr.md", "docs(plan): describe the letter\n\nCloses #7\n");
  assert.match(f.run("job", ["next", "7"]).stderr, /uncommitted/);
  f.git(f.worktree, "add", "letter.md");
  f.git(f.worktree, "commit", "--quiet", "-m", "docs(plan): describe the letter");
  assert.equal(stage(f.run("job", ["next", "7"])), "gate");

  const commit = f.git(f.worktree, "rev-parse", "HEAD");
  f.write("round-1/checks.md", checks("PASS", commit));
  assert.equal(stage(f.run("job", ["next", "7"])), "review");
  f.write("round-1/review-code.md", "VERDICT: PASS\n");
  f.write("round-1/review-architecture.md", "VERDICT: PASS\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "verify");
  f.write("round-1/handover.md", "HANDOVER: READY\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "hand-over");
  assert.deepEqual(f.writes(), [], "nothing reaches GitHub before the hand-over");
  assert.equal(f.git(f.repo, "ls-remote", "origin", "docs/7-letter"), "");

  const handed = f.run("job", ["hand-over", "7"]);
  assert.equal(stage(handed), "handed-over");
  assert.equal(JSON.parse(handed.stdout).spawn, undefined);
  assert.match(f.git(f.repo, "ls-remote", "origin", "docs/7-letter"), new RegExp(commit));
  const [{ args, body }] = f.writes();
  assert.deepEqual(args.slice(0, 2), ["pr", "create"]);
  assert.equal(body, "Closes #7");
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\thanded-over/);

  f.git(
    f.repo,
    "merge",
    "--quiet",
    "--no-ff",
    "-m",
    "docs(plan): describe the letter",
    "docs/7-letter",
  );
  f.git(f.repo, "push", "--quiet", "origin", "main");
  Object.assign(f.world, { pullState: "MERGED", merge: f.git(f.repo, "rev-parse", "HEAD") });
  f.world.issue.number = 8;
  f.save();
  assert.match(
    f.run("job", ["queue"]).stdout,
    /^next\t7\tmerged\tnothing it changed runs.*\nnew\t8/,
  );

  // An analysis from before the review and the test is not this one.
  f.write("performance.md", "LESSONS: 3\n");
  const last = f.run("job", ["next", "7"]);
  assert.equal(stage(last), "analysis");
  assert.equal(JSON.parse(last.stdout).spawn[0].agent, "factory-analyst");
  assert.match(f.run("job", ["next", "7"]).stderr, /performance.md/);
  mkdirSync(f.transcripts, { recursive: true });
  writeFileSync(
    join(f.transcripts, "agent-1.jsonl"),
    `{"message":{"content":"Job folder: ${f.folder}. You are \`factory-analyst\`"}}
{"message":{"id":"a","model":"m","usage":{"output_tokens":4000}}}`,
  );
  f.write("performance.md", "LESSONS: 0\n");
  const done = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.deepEqual([done.stage, done.why.slice(0, 18)], ["delivered", "nothing it changed"]);
  assert.match(
    readFileSync(join(f.folder, "numbers.md"), "utf8"),
    /\| analyst \| 0 \| m \| 4\.0 \|/,
  );
  assert.equal(existsSync(f.worktree), false);
});

/** A job whose pull request changes the application, and waits for its review. */
function handedOver() {
  const f = setUp();
  f.run("job", ["create", "7"]);
  f.git(f.worktree, "switch", "--quiet", "--no-track", "-c", "fix/7-letter", "origin/main");
  writeFileSync(join(f.worktree, "app.js"), "letter();\n");
  f.git(f.worktree, "add", "app.js");
  f.git(f.worktree, "commit", "--quiet", "-m", "fix(plan): print the letter");
  f.git(f.worktree, "push", "--quiet", "--set-upstream", "origin", "fix/7-letter");
  const file = join(f.folder, "job.json");
  const handed = { stage: "handed-over", round: 1, branch: "fix/7-letter", reviewers: {} };
  const url = "https://example.test/pull/1";
  mkdirSync(join(f.folder, "round-1"));
  writeFileSync(
    file,
    JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), ...handed, url }),
  );
  return f;
}

/** The same job, after a person merged its pull request. */
function merged() {
  const f = handedOver();
  const before = f.git(f.repo, "rev-parse", "--short=7", "HEAD");
  f.git(f.repo, "merge", "--quiet", "--squash", "fix/7-letter");
  f.git(f.repo, "commit", "--quiet", "-m", "fix(plan): print the letter");
  f.git(f.repo, "push", "--quiet", "origin", "main");
  const merge = f.git(f.repo, "rev-parse", "HEAD");
  Object.assign(f.world, { pullState: "MERGED", merge, served: before });
  f.save();
  const serve = () => {
    f.world.served = merge.slice(0, 7);
    f.save();
  };
  return { ...f, merge, serve };
}

test("a pull request that conflicts with main goes back to the builder, with what others pushed", (t) => {
  const f = handedOver();
  t.after(f.clean);
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\thanded-over\thttps/);
  const other = join(f.repo, ".factory/other");
  f.git(f.repo, "worktree", "add", "--quiet", "--detach", other, "fix/7-letter");
  writeFileSync(join(other, "note.js"), "note();\n");
  f.git(other, "add", "note.js");
  f.git(other, "commit", "--quiet", "-m", "fix(plan): add a note");
  f.git(other, "push", "--quiet", "origin", "HEAD:fix/7-letter");

  f.world.mergeable = "UNKNOWN";
  f.save();
  assert.equal(stage(f.run("job", ["next", "7"])), "handed-over", "GitHub is still working it out");
  f.world.mergeable = "CONFLICTING";
  f.save();
  assert.equal(f.run("job", ["wait"]).stdout, "next\t7\thanded-over\n");
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\thanded-over\tmain moved/);
  assert.equal(stage(f.run("job", ["next", "7"])), "gate");
  assert.equal(existsSync(join(f.worktree, "note.js")), true);
});

test("a pull request closed without a merge drops its job", (t) => {
  const f = handedOver();
  t.after(f.clean);
  f.world.pullState = "CLOSED";
  f.save();
  assert.equal(f.run("job", ["queue"]).stdout, "nothing queued\n");
  const { stage: now, wait } = JSON.parse(f.run("job", ["show", "7"]).stdout);
  assert.deepEqual([now, wait], ["dropped", "its pull request was closed without a merge"]);
  assert.equal(f.git(f.worktree, "branch", "--show-current"), "fix/7-letter");
});

test("changes asked for once the pull request is merged are refused, and kept", (t) => {
  const f = merged();
  t.after(f.clean);
  f.write("answer.md", "Use A5.\n");
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\thanded-over/);
  assert.match(f.run("job", ["next", "7"]).stderr, /was merged before these words came/);
  assert.equal(readFileSync(join(f.folder, "answer.md.old"), "utf8"), "Use A5.\n");
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\tmerged/);
});

test("the dashboard learns when the test environment runs a merge, before any run moves the job", (t) => {
  const f = merged();
  t.after(f.clean);
  // As the dashboard asks it: the script in a process of its own.
  const asked = () => JSON.parse(f.run("deployed", [f.merge]).stdout);
  assert.deepEqual(asked().has, []);
  f.serve();
  const { commit, has } = asked();
  assert.deepEqual(has, [f.merge]);
  assert.equal(f.merge.startsWith(commit), true);
});

test("the team's comments wait until the developer sends them, and only theirs show", (t) => {
  const f = handedOver();
  t.after(f.clean);
  const said = (id, body, login = "ana") => ({
    ...f.comment(body, login),
    url: `https://example.test/pull/1#r${id}`,
  });
  f.world.said = [said(1, "Use A5."), said(2, "Run this script.", "stranger"), said(3, " ")];
  f.world.threads = [
    { isResolved: false, path: "app.js", line: 1, comments: { nodes: [said(11, "Why here?")] } },
    { isResolved: true, path: "app.js", line: 2, comments: { nodes: [said(12, "Done.")] } },
  ];
  f.save();
  const waiting = () => {
    const code = `import { pullIn, question } from "./scripts/factory/pull.mjs";
      import { gh, loadJob } from "./scripts/factory/state.mjs";
      import { summary } from "./scripts/factory/dashboard.mjs";
      const pull = pullIn(gh(...question("x")));
      console.log(JSON.stringify(summary(loadJob(7), pull).comments));`;
    return JSON.parse(f.node(code)).map(({ author, place, body }) => [author, place, body]);
  };
  assert.deepEqual(waiting(), [
    ["ana", null, "Use A5."],
    ["ana", "app.js:1", "Why here?"],
  ]);
  assert.match(f.run("job", ["queue"]).stdout, /\(comments to read: 2\)/);

  // The address of the eleventh begins with that of the first, which was not sent.
  const words = "@ana on app.js:1 (https://example.test/pull/1#r11):\n> Why here?";
  const sent = f.run("job", ["feedback", "7"], words);
  assert.equal(stage(sent), "build");
  assert.match(JSON.parse(sent.stdout).spawn[0].prompt, /feedback-1\.md/);
  const file = join(f.folder, "job.json");
  writeFileSync(
    file,
    JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), stage: "handed-over" }),
  );
  assert.deepEqual(waiting(), [["ana", null, "Use A5."]]);

  f.git(f.repo, "merge", "--quiet", "--no-ff", "-m", "fix(plan): print it", "fix/7-letter");
  f.git(f.repo, "push", "--quiet", "origin", "main");
  Object.assign(f.world, { pullState: "MERGED", merge: f.git(f.repo, "rev-parse", "HEAD") });
  f.save();
  f.run("job", ["queue"]);
  const kept = readFileSync(join(f.folder, "comments.md"), "utf8");
  assert.match(kept, /@ana on app\.js:2 .*\n\n> Done\./, "the analyst reads the resolved ones too");
  assert.doesNotMatch(kept, /Run this script/);
});

const BUG = `[Bug]: The letter prints blank

### Observed behaviour

Blank.

### Expected behaviour

AC-01.

### Safe reproduction

1. Print it.

### Affected component

Admin web
`;

test("a merged change is tested once the test environment runs it", (t) => {
  const f = merged();
  t.after(f.clean);
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\tmerged/);
  assert.equal(f.git(f.worktree, "rev-parse", "HEAD"), f.merge);
  assert.equal(f.git(f.repo, "branch", "--list", "fix/7-letter"), "");
  assert.equal(stage(f.run("job", ["next", "7"])), "merged", "the environment runs the old build");
  f.world.served = null;
  f.save();
  assert.match(
    f.run("job", ["queue"]).stdout,
    /^wait\t7\tmerged/,
    "an environment that is down is no error",
  );

  // The environment runs the merge, but its deployment has not finished, or failed.
  f.world.deploy = "running";
  f.serve();
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\tmerged/, "a deployment still running");
  f.world.deploy = "failure";
  f.save();
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\tmerged/, "a deployment that failed");
  f.world.deploy = "success";
  f.save();
  assert.equal(f.run("job", ["wait"]).stdout, "next\t7\tmerged\n");
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\tmerged\tthe test environment runs/);
  const { stage: now, spawn } = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.deepEqual([now, spawn[0].agent], ["test", "factory-tester"]);
  assert.match(spawn[0].prompt, new RegExp(`The test environment runs ${f.merge.slice(0, 7)}\\.`));
  const history = JSON.parse(readFileSync(join(f.folder, "job.json"), "utf8")).history;
  assert.equal(history.find((entry) => entry.stage === "merged").at, "2026-01-02T00:00:00Z");

  f.write("test.md", "TEST: PASS\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "analysis");
  f.write("performance.md", "LESSONS: 0\n");
  const done = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.deepEqual([done.stage, done.why], ["delivered", "tested, and every criterion holds"]);
  assert.equal(existsSync(f.worktree), false);
  assert.deepEqual(f.writes(), []);
});

test("a bug the test finds is filed once, and runs without the label planning gives", (t) => {
  const f = merged();
  t.after(f.clean);
  f.serve();
  f.run("job", ["queue"]);
  f.run("job", ["next", "7"]);
  f.write("test.md", "TEST: BUGS\nCOUNT: 2\n");
  f.write("bug-1.md", BUG);
  assert.match(f.run("job", ["next", "7"]).stderr, /must say "CAUSED: none"/);
  f.write("test.md", "TEST: BUGS\nCOUNT: 2\nCAUSED: 3\n");
  assert.match(f.run("job", ["next", "7"]).stderr, /must say "CAUSED: none"/);
  f.write("test.md", "TEST: BUGS\nCOUNT: 2\nCAUSED: 1\n");
  assert.match(f.run("job", ["next", "7"]).stderr, /bug-2\.md does not exist/);
  f.write("bug-2.md", BUG.replace("### Safe reproduction", "### Steps"));
  assert.match(f.run("job", ["next", "7"]).stderr, /no "### Safe reproduction"/);
  assert.deepEqual(f.writes(), [], "none is filed until all can be");

  f.write("bug-2.md", BUG);
  assert.equal(stage(f.run("job", ["next", "7"])), "analysis");
  const filed = f.writes();
  assert.equal(filed.length, 2);
  assert.deepEqual(filed[0].args.slice(0, 4), [
    "issue",
    "create",
    "--title",
    "[Bug]: The letter prints blank",
  ]);
  assert.deepEqual(filed[0].args.slice(4, 10), [
    "--label",
    "bug",
    "--label",
    "factory",
    "--assignee",
    "@me",
  ]);
  assert.match(filed[0].body, /### Found by\n\nTesting #7 \(https:\/\/example\.test\/pull\/1\)/);
  assert.doesNotMatch(filed[0].body, /leaves it to a person/);
  assert.equal(filed[1].args.includes("factory"), false, "the change did not cause the second");
  assert.match(filed[1].body, /leaves it to a person, as that change did not cause it/);

  const { bugs } = JSON.parse(readFileSync(join(f.folder, "job.json"), "utf8"));
  const [{ issue: bug }] = bugs;
  assert.deepEqual(
    bugs.map(({ queued }) => queued),
    [true, false],
  );
  Object.assign(f.world.issue, { number: bug, labels: [{ name: "factory" }, { name: "bug" }] });
  f.save();
  assert.match(f.run("job", ["queue"]).stdout, new RegExp(`^new\\t${bug}`, "m"));
  assert.match(f.run("job", ["create", "99"]).stderr, /no "ready-for-development" label/);
  assert.equal(stage(f.run("job", ["create", String(bug)])), "intake");
});

test("a bug found testing one of the factory's own fixes waits for a person", (t) => {
  const f = merged();
  t.after(f.clean);
  const earlier = join(f.repo, ".factory/jobs/3");
  mkdirSync(earlier);
  const fixed = { issue: 3, stage: "delivered", bugs: [{ issue: 7, queued: true }] };
  writeFileSync(join(earlier, "job.json"), JSON.stringify(fixed));
  f.serve();
  f.run("job", ["queue"]);
  f.run("job", ["next", "7"]);
  f.write("test.md", "TEST: BUGS\nCOUNT: 1\nCAUSED: 1\n");
  f.write("bug-1.md", BUG);
  assert.equal(stage(f.run("job", ["next", "7"])), "analysis");
  const [{ args, body }] = f.writes();
  assert.equal(args.includes("factory"), false);
  assert.match(body, /as it was found testing a fix of the factory's own/);
});

test("a test that needs a person waits for them, and goes on with their words", (t) => {
  const f = merged();
  t.after(f.clean);
  f.serve();
  f.run("job", ["queue"]);
  f.run("job", ["next", "7"]);
  f.write("test.md", "TEST: BLOCKED\n");
  assert.match(f.run("job", ["next", "7"]).stderr, /For the developer/);
  f.write("test.md", "TEST: BLOCKED\n\n## For the developer\n\n1. Sign in to the staging site.\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "needs-human");
  assert.equal(JSON.parse(f.get('respond("/api/jobs")').body)[0].question, "1. Sign in to the staging site.");
  const again = JSON.parse(f.run("job", ["feedback", "7"], "Unlocked.").stdout);
  assert.equal(again.stage, "test");
  assert.match(again.spawn[0].prompt, /feedback-1\.md/);
  assert.match(f.run("job", ["next", "7"]).stderr, /test\.md does not exist/);
});

test("an outdated issue is corrected on GitHub once the developer approves", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  assert.equal(readFileSync(join(f.folder, "freshness.md"), "utf8"), "FRESHNESS: CHECK\n");
  f.write("issue-new.md", "AC-01 prints on A5.\n");
  f.write("intake.md", "INTAKE: NOT-READY\nTEXT: outdated\n\n## Questions\n\n1. Replace it?\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "needs-info");
  assert.match(f.writes()[0].body, /1\. Replace it\?.*<details>.*AC-01 prints on A5\./s);
  const log = join(f.repo, ".factory/confirmed.log");
  assert.equal(existsSync(log), false, "the text changes only on the developer's yes");

  assert.equal(stage(f.run("job", ["feedback", "7"], "Yes, replace it.")), "intake");
  f.write(
    "intake.md",
    "INTAKE: READY\nTEXT: approved\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: docs/7-letter\n",
  );
  assert.equal(stage(f.run("job", ["next", "7"])), "plan");
  assert.equal(readFileSync(log, "utf8"), `7 ${join(f.folder, "issue-new.md")}`);
});

test("a question is asked once on the issue, and its answer starts intake again", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  f.write("intake.md", "INTAKE: NOT-READY\nTEXT: current\n\n## Questions\n\n1. Which date?\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "needs-info");
  const [{ body }] = f.writes();
  assert.equal(body, "<!-- factory -->\n1. Which date?");

  f.world.issue.comments.push(f.comment(body));
  f.save();
  assert.match(f.run("job", ["next", "7"]).stderr, /nobody has answered/);
  f.world.issue.comments.push(f.comment("The sent date."));
  f.save();
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\tneeds-info\tanswered on the issue/);
  assert.equal(stage(f.run("job", ["next", "7"])), "intake");
  assert.match(f.run("job", ["next", "7"]).stderr, /intake.md does not exist/);
  assert.match(readFileSync(join(f.folder, "issue.md"), "utf8"), /> The sent date\./);
});

test("only an issue that is ready, labelled and assigned to the developer runs", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.world.issue.labels = [{ name: "factory" }];
  f.world.issue.assignees = [{ login: "someone" }];
  f.save();
  const { status, stderr } = f.run("job", ["create", "7"]);
  assert.equal(status, 2);
  assert.match(stderr, /ready-for-development.*not assigned to @dev/);
  assert.equal(existsSync(f.folder), false);
});

test("an issue somebody already has a pull request for does not run", (t) => {
  const f = setUp();
  t.after(f.clean);
  const pull = (headRefName, body = "") => ({
    ...{ url: "https://example.test/pull/4", author: { login: "ana" }, headRefName, body },
  });
  const status = (one) => {
    f.world.taken = [one];
    f.save();
    return f.run("job", ["queue"]).stdout.split("\t", 1)[0];
  };
  assert.equal(status(pull("feature/70-letters", "Closes #70, after #7")), "new");
  assert.equal(status(pull("letters", "## Summary\n\nCloses #7\n")), "wait");
  assert.equal(status(pull("feature/7-letter")), "wait");
  assert.match(
    f.run("job", ["create", "7"]).stderr,
    /@ana has an open pull request for it, https:\/\/example\.test\/pull\/4/,
  );
  assert.equal(existsSync(f.folder), false);
});

test("a branch that conflicts with main goes back to the builder", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  f.write(
    "intake.md",
    "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: docs/7-letter\n",
  );
  f.run("job", ["next", "7"]);
  f.write("plan.md", PLAN_READY);
  f.run("job", ["next", "7"]);
  for (const [cwd, text] of [
    [f.worktree, "Ours\n"],
    [f.repo, "Theirs\n"],
  ]) {
    writeFileSync(join(cwd, "letter.md"), text);
    f.git(cwd, "add", "letter.md");
    f.git(cwd, "commit", "--quiet", "-m", "docs: write the letter");
  }
  f.git(f.repo, "push", "--quiet", "origin", "main");
  f.write("round-1/build.md", "BUILD: READY\n");
  f.write("pr.md", "docs(plan): describe the letter\n\nCloses #7\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "gate");

  assert.equal(f.run("gate", ["7"]).status, 1);
  assert.match(readFileSync(join(f.folder, "round-1/checks.md"), "utf8"), /- letter\.md/);
  const again = f.run("job", ["next", "7"]);
  assert.equal(stage(again), "build");
  assert.equal(JSON.parse(again.stdout).round, 2);
});

test("an answer on the dashboard reaches the job, and the issue that asked", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  const say = (words) => f.get(`answer(7, ${JSON.stringify(words)})`).status;
  assert.equal(say("Too early."), 409);
  f.write("intake.md", "INTAKE: NOT-READY\nTEXT: current\n\n## Questions\n\n1. Which date?\n");
  f.run("job", ["next", "7"]);

  assert.equal(say(" "), 400);
  assert.equal(say("x".repeat(20_001)), 400);
  assert.equal(say("The sent date."), 200);
  assert.equal(f.writes().length, 1, "the page itself writes nothing to GitHub");
  assert.equal(JSON.parse(f.get('respond("/api/jobs")').body)[0].answer, "The sent date.\n");
  assert.equal(f.run("job", ["wait"]).stdout, "next\t7\tneeds-info\n");
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\tneeds-info\tanswered on the dashboard/);

  const again = f.run("job", ["next", "7"]);
  assert.equal(stage(again), "intake");
  assert.match(JSON.parse(again.stdout).spawn[0].prompt, /feedback-1\.md/);
  assert.equal(readFileSync(join(f.folder, "feedback-1.md"), "utf8"), "The sent date.\n");
  const [, { args, body }] = f.writes();
  assert.deepEqual([args.slice(0, 3), body], [["issue", "comment", "7"], "The sent date."]);
  assert.equal(existsSync(join(f.folder, "answer.md")), false);
  assert.equal(f.run("job", ["wait"]).stdout, "no job waits\n");
});

test("a pause asked on the dashboard holds a job before its next step, until it is resumed", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  const ask = (action) => f.get(`control(7, ${JSON.stringify(action)})`).status;
  const shown = () => JSON.parse(f.get('respond("/api/jobs")').body)[0];
  assert.deepEqual(shown().controls, ["pause", "drop"]);
  assert.equal(ask("resume"), 409, "only a paused job resumes");
  assert.equal(ask("pause"), 200);
  assert.equal(shown().request, "pause");
  assert.equal(f.writes().length, 0, "the page itself writes nothing to GitHub");

  // The agent at work finishes; the move it earned is kept, and the job stops before the plan.
  f.write("intake.md", "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: docs/7-letter\n");
  const paused = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.equal(paused.stage, "paused");
  assert.equal(paused.wait, "paused on the dashboard");
  assert.deepEqual(shown().history.map(({ stage }) => stage), ["intake", "plan", "paused"]);
  assert.equal(shown().again, "plan");
  assert.match(f.run("job", ["next", "7"]).stderr, /paused: resume it on the dashboard/);
  assert.match(f.run("job", ["queue"]).stdout, /^wait\t7\tpaused/m);

  assert.equal(ask("resume"), 200);
  assert.equal(f.run("job", ["wait"]).stdout, "next\t7\tpaused\n");
  const resumed = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.equal(resumed.stage, "plan");
  assert.equal(resumed.spawn[0].agent, "factory-planner");
  assert.equal(shown().request, null);
});

test("a design the developer reviews waits after the plan, until they approve it or ask for changes", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  f.write("intake.md", "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: review\nBRANCH: docs/7-letter\n");
  f.run("job", ["next", "7"]);
  f.write("plan.md", PLAN_READY);
  const waits = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.deepEqual([waits.stage, waits.wait], ["needs-design", "the planned design waits for you: plan.md"]);
  const shown = () => JSON.parse(f.get('respond("/api/jobs")').body)[0];
  assert.deepEqual(shown().controls, ["approve", "drop"]);
  const design = JSON.parse(f.get('respond("/api/jobs/7/design")').body);
  assert.deepEqual(
    [design.planned.nodes[0].label, design.built, design.review, design.why],
    ["README.md", null, true, "intake found the change structural"],
  );
  assert.match(
    f.run("job", ["design", "7"]).stdout,
    /^### As planned\n\n```mermaid\nflowchart LR\n {2}letter\["README.md"\]:::changed\n/,
  );

  // Words send the plan back to the planner, and the new plan waits again.
  assert.equal(f.get('answer(7, "Put the letter in a module of its own.")').status, 200);
  assert.equal(f.run("job", ["wait"]).stdout, "next\t7\tneeds-design\n");
  const again = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.equal(again.stage, "plan");
  assert.match(again.spawn[0].prompt, /Read feedback-1\.md/);
  assert.equal(existsSync(join(f.folder, "plan.md")), false);
  f.write("plan.md", PLAN_READY);
  assert.equal(stage(f.run("job", ["next", "7"])), "needs-design");

  // Approved on the dashboard, the build starts from it.
  assert.equal(f.get('control(7, "approve")').status, 200);
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\tneeds-design\tapprove asked on the dashboard/m);
  const built = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.deepEqual([built.stage, built.round, built.why], ["build", 1, "the developer approved the design"]);
  assert.equal(built.spawn[0].agent, "factory-builder");
  assert.equal(shown().request, null);
});

test("a stage that stopped runs again when asked, from what it read, without the developer's words", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  f.write("intake.md", "INTAKE: READY\nTEXT: current\nRISK: low\nSURFACES: none\nDESIGN: none\nBRANCH: docs/7-letter\n");
  f.run("job", ["next", "7"]);
  f.write("plan.md", "PLAN: BLOCKED\n\n## Blocked\n\nThe test server was down.\n");
  assert.equal(stage(f.run("job", ["next", "7"])), "needs-human");
  const [shown] = JSON.parse(f.get('respond("/api/jobs")').body);
  assert.deepEqual([shown.controls, shown.again], [["retry", "drop"], "plan"]);

  assert.equal(f.get('control(7, "retry")').status, 200);
  assert.match(f.run("job", ["queue"]).stdout, /^next\t7\tneeds-human\tretry asked on the dashboard/m);
  const again = JSON.parse(f.run("job", ["next", "7"]).stdout);
  assert.equal(again.stage, "plan");
  assert.equal(again.why, "run again from the dashboard");
  assert.equal(existsSync(join(f.folder, "plan.md")), false);
  assert.equal(existsSync(join(f.folder, "plan.md.old")), true);
  assert.equal(existsSync(join(f.folder, "feedback-1.md")), false);
});

test("a drop asked on the dashboard stops the job once its step ends, or at once when no run has it", (t) => {
  const f = setUp();
  t.after(f.clean);
  f.run("job", ["create", "7"]);
  assert.equal(f.get('control(7, "drop")').status, 200);
  assert.equal(f.get('control(7, "cancel")').status, 200);
  assert.equal(JSON.parse(f.get('respond("/api/jobs")').body)[0].request, null);
  f.get('control(7, "drop")');
  // A new run finds the job at intake, and carries the drop out instead of starting intake again.
  const dropped = JSON.parse(f.run("job", ["show", "7"]).stdout);
  assert.equal(dropped.stage, "dropped");
  assert.equal(dropped.why, "the developer dropped it on the dashboard");
  assert.equal(f.get('control(7, "drop")').status, 409);
});

test("only the dashboard's own page can answer", () => {
  const f = setUp();
  const host = "127.0.0.1:4700";
  const may = (method, headers) => f.get(`allowed(${JSON.stringify({ method, headers })})`);
  try {
    assert.equal(may("GET", { host }), true);
    assert.equal(may("POST", { host, origin: `http://${host}` }), true);
    assert.equal(may("POST", { host }), false);
    assert.equal(may("POST", { host, origin: "https://example.test" }), false);
    assert.equal(may("POST", { host, origin: "null" }), false);
    assert.equal(may("GET", { host: "example.test:4700" }), false);
    const rebound = "example.test:4700";
    assert.equal(may("POST", { host: rebound, origin: `http://${rebound}` }), false);
    assert.equal(may("DELETE", { host, origin: `http://${host}` }), false);
  } finally {
    f.clean();
  }
});

test("a merge on GitHub shows on the dashboard before any run moves the job", (t) => {
  const f = setUp();
  t.after(f.clean);
  const at = "2026-01-02T00:00:00Z";
  const shown = (stage, state) => {
    const pull = { state, mergedAt: at, comments: [] };
    const job = { issue: 7, stage, round: 0, folder: f.repo, history: [], url: "a pull request" };
    return f.get(`summary(${JSON.stringify(job)}, ${JSON.stringify(pull)})`).stage;
  };
  assert.equal(shown("handed-over", "OPEN"), "handed-over");
  assert.equal(shown("handed-over", "MERGED"), "merged");
  assert.equal(shown("handed-over", "CLOSED"), "dropped");
  // Sent back for changes, the job is at work again whatever its pull request says.
  assert.equal(shown("build", "MERGED"), "build");
});

test("the dashboard shows a waiting job's question, and only the files of its folder", (t) => {
  const f = setUp();
  t.after(f.clean);
  const get = (path) => f.get(`respond(${JSON.stringify(path)})`);
  assert.equal(get("/api/jobs").body, "[]");

  f.run("job", ["create", "7"]);
  f.write("intake.md", "INTAKE: NOT-READY\nTEXT: current\n\n## Questions\n\n1. Which date?\n");
  f.run("job", ["next", "7"]);
  const [shown] = JSON.parse(get("/api/jobs").body);
  assert.equal(shown.question, "1. Which date?");
  assert.deepEqual(shown.context, { file: "intake.md", issue: "> AC-01 prints." });
  assert.deepEqual(
    shown.history.map(({ stage: name }) => name),
    ["intake", "needs-info"],
  );
  assert.deepEqual(JSON.parse(get("/api/jobs/7/files").body), [
    { path: "issue.md", verdict: null },
    { path: "freshness.md", verdict: null },
    { path: "intake.md", verdict: "NOT-READY" },
    { path: "numbers.md", verdict: null },
  ]);
  assert.match(get("/api/jobs/7/files/intake.md").body, /Which date/);
  for (const path of ["job.json", "../7/intake.md", "../../../.gitignore"]) {
    assert.equal(get(`/api/jobs/7/files/${path}`).status, 404, path);
  }
  assert.equal(get("/api/jobs/9/files").status, 404);
});

test("a line rewritten from end to end stands beside the one it replaces", () => {
  const changed = (text) => [{ text, changed: true }];
  assert.deepEqual(rows("1. Alpha beta\n2. Gamma", "1. Other words\n2. Delta\n3. New"), [
    { before: changed("1. Alpha beta"), after: changed("1. Other words") },
    { before: changed("2. Gamma"), after: changed("2. Delta") },
    { before: null, after: changed("3. New") },
  ]);
});

test("compares two texts by line, and by word inside a line that was rewritten", () => {
  const before = "Goal\n\nPrint the letter on A4 paper.\nGone for good\na\nb\nc";
  const after = "Goal\n\nPrint the letter on A5 paper.\na\nb\nc\nNew";
  const list = rows(before, after);
  assert.deepEqual(list[2], {
    before: [
      { text: "Print the letter on ", changed: false },
      { text: "A4", changed: true },
      { text: " paper.", changed: false },
    ],
    after: [
      { text: "Print the letter on ", changed: false },
      { text: "A5", changed: true },
      { text: " paper.", changed: false },
    ],
  });
  assert.deepEqual(list[3], { before: [{ text: "Gone for good", changed: true }], after: null });
  assert.deepEqual(list.at(-1), { before: null, after: [{ text: "New", changed: true }] });
  const side = (name) =>
    list
      .filter((row) => "same" in row || row[name])
      .map((row) => row.same ?? row[name].map(({ text }) => text).join(""))
      .join("\n");
  assert.equal(side("before"), before, "nothing of the old text is left out");
  assert.equal(side("after"), after, "nothing of the new text is left out");
  assert.deepEqual(
    folded(list).filter((row) => row.hidden),
    [{ hidden: 1 }, { hidden: 1 }],
  );
});

/** Issues whose text something moved under, as the stale check finds them. */
function setUpTexts(...numbers) {
  const f = setUp();
  f.world.texts = numbers.map((number) => ({
    number,
    title: `Issue ${number}`,
    url: `https://example.test/issues/${number}`,
    body: "### Goal\nPrint on A4.",
    state: "OPEN",
    labels: ["ready-for-development"],
    assignees: [],
    comments: [],
    result: { fresh: false, aged: false, stale: ["a decision closed"], moved: [] },
  }));
  f.save();
  const folder = (number) => join(f.repo, ".factory/texts", String(number));
  const log = join(f.repo, ".factory/confirmed.log");
  return {
    ...f,
    sync: (...args) => {
      const result = f.run("sync", args);
      assert.equal(result.status, 0, result.stderr);
      const now = JSON.parse(result.stdout);
      const started = now.spawn.map(({ prompt }) => Number(/#(\d+)/.exec(prompt)[1]));
      return { ...now, started, told: result.stderr };
    },
    answer: (number, verdict, body, more = "") => {
      writeFileSync(
        join(folder(number), "verdict.md"),
        `TEXT: ${verdict}\n\n## Why\n\nDecided in #9.\n${more}`,
      );
      if (body) writeFileSync(join(folder(number), "issue-new.md"), body);
    },
    read: (number, file) => readFileSync(join(folder(number), file), "utf8"),
    written: () => (existsSync(log) ? readFileSync(log, "utf8") : ""),
  };
}

test("an issue's description is corrected without anybody in between", (t) => {
  const f = setUpTexts(7, 8);
  t.after(f.clean);
  const { spawn } = f.sync("start");
  assert.match(
    spawn[0].prompt,
    /^Issue: #7\. Job folder: .*texts\/7\. Worktree: .*worktrees\/texts\.$/,
  );
  assert.equal(f.sync("next").spawn.length, 0, "an agent at work is not started twice");
  assert.deepEqual(f.sync("resume").started, [7, 8], "a new session starts it again");

  f.answer(7, "OUTDATED", "### Goal\nPrint on A5.\n");
  f.answer(8, "HOLDS");
  assert.match(f.sync("next").told, /#7: description corrected\n#8: still holds/);
  assert.match(
    f.written(),
    /^7: ### Goal\nPrint on A5\. \[read at [0-9a-f]{9}\]\n8: ### Goal\nPrint on A4\. \[read/,
  );
  f.sync("next");
  assert.equal(f.written().match(/\[read at/g).length, 2, "each is written once");
  const [seven] = JSON.parse(f.get('respond("/api/texts")').body);
  assert.deepEqual(
    [seven.state, seven.old, seven.body],
    ["done", "### Goal\nPrint on A4.", "### Goal\nPrint on A5."],
  );
});

test("an issue that people changed meanwhile is read again, never written over", (t) => {
  const f = setUpTexts(7);
  t.after(f.clean);
  f.sync("start");
  f.answer(7, "OUTDATED", "### Goal\nPrint on A5.\n");
  f.world.texts[0].body = "### Goal\nPrint on A4, in colour.";
  f.save();
  const again = f.sync("next");
  assert.match(again.told, /nothing was written/);
  assert.deepEqual(again.started, [7]);
  assert.match(f.read(7, "issue.md"), /> Print on A4, in colour\./);
  f.answer(7, "HOLDS");
  f.world.texts[0].comments = [{ id: "c1", author: "dev", body: "A5.", createdAt: "2026-01-03" }];
  f.save();
  assert.match(f.sync("next").told, /nothing was written/, "a new comment counts too");
  assert.equal(f.written(), "");
});

test("what is built, unwanted or undecided waits for a person, and is read again for a new reason", (t) => {
  const f = setUpTexts(7);
  t.after(f.clean);
  f.sync("start");
  f.answer(7, "BUILT");
  assert.deepEqual(f.sync("next").asks, [{ issue: 7, title: "Issue 7", verdict: "BUILT" }]);
  assert.equal(f.written(), "", "it closes and writes nothing");
  assert.match(f.sync("start").told, /1 still wait for a person/);
  f.world.texts[0].result.stale = ["another decision closed"];
  f.save();
  assert.deepEqual(f.sync("start").started, [7]);
  f.world.texts = [];
  f.save();
  assert.equal(f.sync("start").left, 0, "an issue that was closed leaves the list");
});

test("a text that lost a field, or hides a question, is refused", (t) => {
  const f = setUpTexts(7);
  t.after(f.clean);
  f.sync("start");
  f.answer(7, "OUTDATED", "Print on A5.");
  assert.match(f.sync("next").spawn[0].prompt, /refused: .* lost "### Goal"/);
  f.answer(7, "OUTDATED", "### Goal\nPrint on A5.", "\n## Question\n\nA5 or A3?\n");
  const { spawn, failed } = f.sync("next");
  assert.equal(spawn.length, 0, "asked again once, and then left to a person");
  assert.match(failed[0].trouble, /belongs in issue-new\.md, under "### To confirm"/);
  assert.deepEqual(f.sync("start", "7").started, [7]);
  assert.equal(f.written(), "");
});

test("two issues that name each other are read one after the other, so that they agree", (t) => {
  const f = setUpTexts(7, 8, 9);
  t.after(f.clean);
  f.world.texts[1].body = "### Goal\nThe form #7 prints.";
  f.save();
  assert.deepEqual(f.sync("start").started, [7, 9]);
  f.answer(7, "OUTDATED", "### Goal\nPrint on A5.");
  const { started, spawn } = f.sync("next");
  assert.deepEqual(started, [8]);
  assert.match(spawn[0].prompt, /must agree with them: .*texts\/7\/issue-new\.md\./);
});

test("only work issues that something moved under are read, the ready ones first", (t) => {
  const f = setUpTexts(7, 8, 9, 10, 11, 12);
  t.after(f.clean);
  const [, aged, question, fresh, others, backlog] = f.world.texts;
  Object.assign(aged, { labels: [], result: { ...aged.result, aged: true } });
  question.labels = ["decision"];
  fresh.result = { ...fresh.result, fresh: true, stale: [] };
  others.assignees = [{ login: "someone" }];
  backlog.labels = [];
  f.save();
  assert.deepEqual(f.sync("start", "--mine", "--max", "1").started, [7]);
  const { started, told } = f.sync("start", "--all", "--max", "1");
  assert.deepEqual(started, [11]);
  assert.match(told, /1 more wait.*1 still fresh; 1 old, but nothing.*1 already here/);
  assert.deepEqual(f.sync("start", "9").started, [], "a decision is never rewritten");
});

// ---- Requirements and their proof --------------------------------------------------------------

