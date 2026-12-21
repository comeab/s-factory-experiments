// What the dashboard does for the developer beyond the board: questions as choices, notifications,
// the review brief, the numbers of the line, and the design drawn and compared with the branch.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { activityOf, QUIET_MS, signalOf, stepsIn } from "./activity.mjs";
import { brief } from "./brief.mjs";
import {
  asPlanned,
  builtDesign,
  designProblem,
  designReport,
  driftOf,
  importsIn,
  parseFlowchart,
  plannedDesign,
  resolveImport,
  toMermaid,
} from "./design.mjs";
import { iconFor, needsYou, newsBetween } from "./dashboard/notify.js";
import { choose, chooseRecommended, chosen, offersChoices, questionsIn } from "./dashboard/questions.js";
import { byStage, trends, weekOf } from "./numbers.mjs";

const QUESTIONS = `1. Should a partial refund show as its own line,
   or change the order's total?
   - **Recommended:** its own line: the total stays what was paid.
   - a new total
2. Which date format?
   - ISO 8601
   - the shop's locale (recommended)
3. Anything else we should know?`;

test("an agent's questions are read with the answers each offers, and the one it recommends", () => {
  const questions = questionsIn(QUESTIONS);
  assert.deepEqual(
    questions.map(({ number, text }) => [number, text]),
    [
      [1, "Should a partial refund show as its own line, or change the order's total?"],
      [2, "Which date format?"],
      [3, "Anything else we should know?"],
    ],
  );
  assert.deepEqual(questions[0].options, [
    { text: "its own line: the total stays what was paid.", recommended: true },
    { text: "a new total", recommended: false },
  ]);
  assert.equal(questions[1].options[1].recommended, true);
  assert.equal(offersChoices(questions), true);
  assert.equal(offersChoices(questionsIn("1. Which date?\n2. Which size?")), false);
  assert.deepEqual(questionsIn(null), []);
});

test("a choice writes its question's line of the answer, and keeps what the developer typed", () => {
  const questions = questionsIn(QUESTIONS);
  let draft = chooseRecommended("", questions);
  assert.equal(draft, "1. its own line: the total stays what was paid.\n2. the shop's locale");
  draft = choose(`${draft}\n\nShip it before the sale.`, 2, "ISO 8601");
  draft = choose(draft, 3, "No.");
  assert.equal(
    draft,
    "1. its own line: the total stays what was paid.\n2. ISO 8601\n3. No.\n\nShip it before the sale.",
  );
  assert.equal(chosen(draft, 2), "ISO 8601");
  assert.equal(chosen(draft, 4), null);
  // What the developer chose already is kept when every recommendation is taken.
  assert.equal(chosen(chooseRecommended(draft, questions), 2), "ISO 8601");
  assert.equal(choose("Some words", 1, "Yes"), "1. Yes\nSome words");
});

const shown = (issue, stage, more = {}) => ({ issue, title: `Job ${issue}`, stage, comments: [], bugs: [], ...more });

test("the developer hears of what needs them and what is ready, not of every move", () => {
  const before = [
    shown(1, "intake"),
    shown(2, "verify"),
    shown(3, "handed-over"),
    shown(4, "test"),
    shown(5, "review"),
  ];
  const after = [
    shown(1, "needs-info"),
    shown(2, "handed-over"),
    shown(3, "handed-over", { conflicts: true, comments: [{}, {}] }),
    shown(4, "delivered", { bugs: [{ issue: 9 }] }),
    shown(5, "verify"),
    shown(6, "needs-human", { why: "the builder is blocked" }),
    shown(7, "intake"),
  ];
  assert.deepEqual(
    newsBetween(before, after).map(({ tag, title }) => [tag, title]),
    [
      ["1-asks", "#1 has a question for you"],
      ["2-ready", "#2: its pull request is ready"],
      ["3-conflicts", "#3 conflicts with main"],
      ["3-comments", "#3: 2 new review comments"],
      ["4-bugs", "Testing #4 filed 1 bug"],
      ["4-delivered", "#4 is delivered"],
      ["6-stopped", "#6 is stopped and needs you"],
    ],
  );
  assert.equal(newsBetween(after, after).length, 0, "nothing changed, nothing to say");
  assert.deepEqual(
    after.filter(needsYou).map(({ issue }) => issue),
    [1, 3, 6],
  );
});

test("the tab's icon counts what waits on the developer", () => {
  const svg = (count) => decodeURIComponent(iconFor(count).replace("data:image/svg+xml,", ""));
  assert.doesNotMatch(svg(0), /<text/);
  assert.match(svg(3), />3<\/text>/);
  assert.match(svg(250), />99<\/text>/);
});

const FOLDER = {
  "intake.md": "INTAKE: READY\nRISK: high\n\n## Why\n\nIt moves money.\n\nMore detail.\n",
  "plan.md": "PLAN: READY\n\n## Limits\n\n- One currency.\n",
  "round-1/checks.md": "GATE: PASS\nCOMMIT: a\n",
  "round-1/review-code.md": "VERDICT: CHANGES\n\n## Findings\n\n1. `a.ts:3` — rounds down.\n",
  "round-1/review-security.md": "VERDICT: PASS\n\n## Notes\n\nThe key stays on the server.\n",
  "round-2/build.md": "BUILD: READY\n\n## Done\n\n- Rounds half up now.\n",
  "round-2/checks.md":
    "GATE: PASS\nCOMMIT: b\n\n## Requirements this change touches\n\n- PAY-002: proven.\n",
  "round-2/review-code.md": "VERDICT: PASS\n",
  "round-2/review-security.md": "VERDICT: PASS\n",
  "round-2/handover.md":
    "HANDOVER: READY\n\n## Criteria\n\n| Criterion | Evidence | Verified |\n| --- | --- | --- |\n| AC-01 | `a.test.ts:9` | yes |\n\n## For the developer\n\nStart at `a.ts:3`.\n",
};

test("the review brief gathers what the agents found, round by round, for whoever merges", () => {
  const job = {
    issue: 7,
    title: "Pay by card",
    url: "https://example.test/pull/9",
    branch: "feat/7-card",
    risk: "high",
    round: 2,
    roundLimit: 3,
    reviewers: { code: "opus", security: "opus" },
    worktree: "/trees/7",
  };
  const text = brief(job, (file) => FOLDER[file] ?? null, {
    files: [{ path: "a.ts", added: 3, removed: 1 }, { path: "logo.png", added: null, removed: null }],
    checks: [["test", "npm test"]],
    here: true,
  });
  const order = [
    "# #7 Pay by card",
    "[its diff](https://example.test/pull/9/files)",
    "## Where to look first\n\nStart at `a.ts:3`.",
    "## The criteria, as verified in round 2",
    "## Why this risk\n\nIt moves money.\n\n## How",
    "Reviews: code asked for changes, security passed.",
    "**What code found:**\n\n1. `a.ts:3` — rounds down.",
    "**What round 2 did about it:**\n\n- Rounds half up now.",
    "**From the security review:**\n\nThe key stays on the server.",
    "**Gaps the plan left, which the pull request states:**\n\n- One currency.",
    "## Requirements this change touches\n\n- PAY-002: proven.",
    "| `logo.png` | binary | binary |",
    "| **2 files** | **3** | **1** |",
    "cd /trees/7   # the branch is checked out here\nnpm test   # test",
  ];
  let from = 0;
  for (const part of order) {
    const at = text.indexOf(part, from);
    assert.ok(at >= 0, `missing, or out of order: ${part}`);
    from = at;
  }
  assert.doesNotMatch(text, /More detail/, "only the first paragraph of why");

  const early = brief({ ...job, round: 1, url: null }, (file) => FOLDER[file] ?? null);
  assert.match(early, /The verifier has not said yet/);
  assert.match(early, /## The criteria\n\nNot verified yet\./);
  assert.match(early, /git fetch origin feat\/7-card && git switch feat\/7-card/);
});

// ---- The numbers of the line -------------------------------------------------------------------

const walk = (day, steps) => steps.map(([stage, time]) => ({ stage, at: `2026-12-${day}T${time}:00.000Z` }));

// Started in the week of 14 December, straight through to its pull request in 100 minutes.
const QUICK = {
  history: walk(15, [["intake", "10:00"], ["plan", "10:10"], ["build", "10:30"], ["gate", "11:00"], ["review", "11:10"], ["verify", "11:30"], ["handed-over", "11:40"]]),
  tokens: [
    { agent: "intake", written: 1000 },
    { agent: "planner", written: 2000 },
    { agent: "builder", written: 10_000 },
    { agent: "reviewer-code", written: 3000 },
  ],
  rounds: [{ gate: "PASS", reviews: { code: "PASS" } }],
};

// Started in the week of 7 December, asked the developer for an hour, took two rounds, then delivered.
const SLOW = {
  history: [
    ...walk("08", [["intake", "09:00"], ["needs-info", "09:05"], ["intake", "10:05"], ["plan", "10:15"], ["build", "10:30"], ["gate", "10:50"], ["review", "11:00"]]),
    ...walk("08", [["build", "11:20"], ["gate", "11:40"], ["review", "11:50"], ["verify", "12:00"], ["handed-over", "12:10"]]),
    ...walk(15, [["delivered", "09:00"]]),
  ],
  tokens: [{ agent: "builder", written: 20_000 }],
  rounds: [
    { gate: "PASS", reviews: { code: "CHANGES", security: "PASS" } },
    { gate: "FAIL", reviews: { code: "PASS", security: "PASS" } },
  ],
};

// Too old for the last eight weeks.
const OLD = { history: [{ stage: "intake", at: "2026-09-01T09:00:00.000Z" }], tokens: [{ agent: "intake", written: 99_999 }], rounds: [] };

const NOW = Date.parse("2026-12-16T12:00:00.000Z");

test("a week starts on Monday, in UTC", () => {
  assert.equal(weekOf("2026-12-16T12:00:00.000Z"), "2026-12-14");
  assert.equal(weekOf("2026-12-20T23:59:59.000Z"), "2026-12-14");
  assert.equal(weekOf("2026-12-21T00:00:00.000Z"), "2026-12-21");
});

test("a job's stages add up every visit, and its agents' tokens, but not the waits", () => {
  assert.deepEqual(byStage(SLOW, NOW).slice(0, 4), [
    { stage: "intake", minutes: 15, tokens: 0 },
    { stage: "plan", minutes: 15, tokens: 0 },
    { stage: "build", minutes: 40, tokens: 20_000 },
    { stage: "gate", minutes: 20, tokens: 0 },
  ]);
  assert.deepEqual(
    byStage(QUICK, NOW).find(({ stage }) => stage === "review"),
    { stage: "review", minutes: 20, tokens: 3000 },
  );
});

test("the trends count each week, the time to a pull request without waits, and where the line struggles", () => {
  const { overall, weeks, stages, struggles } = trends([QUICK, SLOW, OLD], NOW);
  assert.equal(weeks.length, 8);
  assert.equal(weeks[0].start, "2026-10-26");
  assert.deepEqual(weeks.at(-2), { start: "2026-12-07", started: 1, pullRequests: 1, delivered: 0, tokens: 20_000, minutesToPullRequest: 130 });
  assert.deepEqual(weeks.at(-1), { start: "2026-12-14", started: 1, pullRequests: 1, delivered: 1, tokens: 16_000, minutesToPullRequest: 100 });
  assert.deepEqual(overall, { pullRequests: 2, minutesToPullRequest: 115, tokensPerJob: 18_000 });
  assert.deepEqual(stages.find(({ stage }) => stage === "build"), { stage: "build", tokens: 30_000, minutes: 35 });
  assert.deepEqual(struggles, {
    jobs: 2,
    neededYou: 1,
    gate: { failed: 1, runs: 3 },
    reviews: [
      { lens: "code", changes: 1, total: 3 },
      { lens: "security", changes: 0, total: 2 },
    ],
    rounds: 1.5,
  });
});

// ---- What the agents are doing -----------------------------------------------------------------

const ROOT = "/work/.factory/worktrees/7";
const line = (type, at, content, more = {}) =>
  JSON.stringify({ type, timestamp: at, message: { role: type, content, ...more } });
const use = (id, name, input) => ({ type: "tool_use", id, name, input });
const result = (id, error) => ({ type: "tool_result", tool_use_id: id, content: error ?? "ok", is_error: Boolean(error) });
const BUILDER = [
  line("user", "2026-12-21T10:00:00Z", "Job folder: /work/.factory/jobs/7. You are `factory-builder`. Round: 2."),
  line("assistant", "2026-12-21T10:00:05Z", [{ type: "thinking", thinking: "" }, { type: "text", text: "I start with the plan." }]),
  line("assistant", "2026-12-21T10:00:06Z", [use("a", "Read", { file_path: `${ROOT}/src/letter.js` })]),
  line("user", "2026-12-21T10:00:07Z", [result("a")]),
  line("assistant", "2026-12-21T10:00:08Z", [use("b", "Bash", { command: "npm test\n  -- letter" })]),
  line("user", "2026-12-21T10:00:20Z", [result("b", [{ type: "text", text: "1 failed" }])]),
  line("assistant", "2026-12-21T10:00:21Z", [use("c", "Grep", { pattern: "print", path: `${ROOT}/src` })]),
  "{\"type\":\"assistant\",", // a line still being written
].join("\n");

test("an agent's transcript reads as its steps: what it read, ran, searched and said, and what failed", () => {
  const { started, updated, finished, steps } = stepsIn(BUILDER, [ROOT]);
  assert.deepEqual([started, updated, finished], ["2026-12-21T10:00:00Z", "2026-12-21T10:00:21Z", false]);
  assert.deepEqual(
    steps.map(({ kind, text, running, error }) => [kind, text, running, error]),
    [
      ["say", "I start with the plan.", false, null],
      ["read", "src/letter.js", false, null],
      ["run", "npm test -- letter", false, "1 failed"],
      ["search", '"print" in src', true, null],
    ],
  );
  const ended = `${BUILDER}\n${line("assistant", "2026-12-21T10:01:00Z", [{ type: "text", text: "Built." }], { stop_reason: "end_turn" })}`;
  const done = stepsIn(ended, [ROOT]);
  assert.equal(done.finished, true);
  assert.equal(done.steps.some((step) => step.running), false);
});

test("an agent looks stuck when it is quiet, loops, or fails step after step; never once it finished", () => {
  const now = Date.parse("2026-12-21T10:30:00Z");
  const at = (minutes) => new Date(now - minutes * 60_000).toISOString();
  const step = (text, more = {}) => ({ at: at(1), kind: "run", text, running: false, error: null, ...more });
  const agent = (steps, updated = at(1), finished = false) => ({ finished, updated, steps });
  assert.equal(signalOf(agent([step("npm test")]), now), null);
  assert.equal(signalOf(agent([step("a"), step("b", { running: true })], at(QUIET_MS / 60_000 + 2)), now).kind, "slow");
  assert.equal(signalOf(agent([step("a")], at(12)), now).kind, "quiet");
  assert.match(signalOf(agent([step("npm test"), step("x"), step("npm test"), step("npm test")]), now).text, /3 times in its last 4: npm test/);
  const failing = ["a", "b", "c", "d"].map((text) => step(text, { error: "no" }));
  assert.equal(signalOf(agent(failing), now).kind, "failing");
  assert.equal(signalOf(agent([step("a")], at(60), true), now), null);
});

test("a running job's activity is its agents of the stage it is in, from their transcripts", () => {
  const home = mkdtempSync(join(tmpdir(), "activity-"));
  const before = process.env.CLAUDE_CONFIG_DIR;
  process.env.CLAUDE_CONFIG_DIR = home;
  try {
    const folder = join(home, "projects/repo/session/subagents");
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "agent-1.jsonl"), BUILDER);
    writeFileSync(join(folder, "agent-1.meta.json"), JSON.stringify({ agentType: "factory-builder" }));
    // Another job's agent, at the same time.
    writeFileSync(join(folder, "agent-2.jsonl"), BUILDER.replace("jobs/7", "jobs/8"));
    // Each was last written at its last step, whatever the clock of the machine says.
    const written = new Date("2026-12-21T10:00:21Z");
    for (const name of ["agent-1.jsonl", "agent-2.jsonl"]) utimesSync(join(folder, name), written, written);
    const job = {
      stage: "build",
      folder: "/work/.factory/jobs/7",
      worktree: ROOT,
      history: [{ stage: "build", at: "2026-12-21T09:59:50Z" }],
    };
    const now = Date.parse("2026-12-21T10:00:30Z");
    const [builder, ...others] = activityOf(job, { now });
    assert.deepEqual(others, []);
    assert.deepEqual([builder.agent, builder.round, builder.count, builder.signal], ["builder", 2, 4, null]);
    assert.equal(builder.steps.at(-1).text, '"print" in src');
    // A job that waits shows none, and neither does an agent of the stage before.
    assert.deepEqual(activityOf({ ...job, stage: "needs-human" }, { now }), []);
    assert.deepEqual(activityOf({ ...job, history: [{ stage: "review", at: "2026-12-21T10:05:00Z" }] }, { now }), []);
  } finally {
    if (before === undefined) delete process.env.CLAUDE_CONFIG_DIR;
    else process.env.CLAUDE_CONFIG_DIR = before;
    rmSync(home, { recursive: true });
  }
});

// ---- The design, planned and built -------------------------------------------------------------

const PLAN = `# Plan

## Design

How the pieces fit.

\`\`\`mermaid
flowchart LR
  page[src/web/Pay.tsx]:::new -->|POST /pay| route[src/routes/pay.ts]:::changed
  route --> card["src/pay/card.ts"]:::new
  card -.-> log[(src/audit/log.ts)]:::reused
  old[src/pay/legacy.ts]:::removed
  classDef new fill:#e6f4ea
\`\`\`

## Tasks

1. The page.
`;

test("the planner's design reads from plan.md: boxes by kind, arrows with their words", () => {
  const design = plannedDesign(PLAN);
  assert.equal(design.direction, "LR");
  assert.deepEqual(
    design.nodes.map(({ id, label, kind }) => [id, label, kind]),
    [
      ["page", "src/web/Pay.tsx", "new"],
      ["route", "src/routes/pay.ts", "changed"],
      ["card", "src/pay/card.ts", "new"],
      ["log", "src/audit/log.ts", "reused"],
      ["old", "src/pay/legacy.ts", "removed"],
    ],
  );
  assert.equal(design.nodes.find((node) => node.id === "log").shape, "store");
  assert.deepEqual(
    design.edges.map(({ from, to, label, dashed }) => [from, to, label ?? null, Boolean(dashed)]),
    [
      ["page", "route", "POST /pay", false],
      ["route", "card", null, false],
      ["card", "log", null, true],
    ],
  );
  // Drawn again as Mermaid, it reads back the same.
  assert.deepEqual(parseFlowchart(toMermaid(design)), design);
  assert.equal(designProblem(PLAN), null);
  assert.match(designProblem("# Plan\n\n## Tasks\n"), /no ## Design/);
  assert.match(designProblem("## Design\n\nIn words only.\n"), /no Mermaid flowchart/);
  assert.match(designProblem("## Design\n\n```mermaid\nflowchart TD\n  a[x.ts] --> b[y.ts]:::new\n```\n"), /unmarked: a/);
});

test("the branch's design comes from its diff and its imports, and the drift from the plan", () => {
  const sources = {
    "src/web/Pay.tsx": 'import { pay } from "../routes/pay.js";\nimport React from "react";\nimport { brand } from "../pay/card";',
    "src/routes/pay.ts": 'import { charge } from "../pay/card";\nimport { retry } from "../pay/retry";',
    "src/pay/card.ts": 'export * from "../audit/log";',
    "src/pay/retry.ts": "",
    "src/audit/log.ts": "",
  };
  assert.deepEqual(importsIn(sources["src/web/Pay.tsx"]), ["../routes/pay.js", "react", "../pay/card"]);
  const files = new Set([...Object.keys(sources), "src/pay/legacy.ts", "src/pay/card.test.ts"]);
  assert.equal(resolveImport("src/web/Pay.tsx", "../routes/pay.js", files), "src/routes/pay.ts");
  assert.equal(resolveImport("src/web/Pay.tsx", "react", files), null);
  const built = builtDesign(
    [
      { status: "A", path: "src/web/Pay.tsx" },
      { status: "M", path: "src/routes/pay.ts" },
      { status: "M", path: "src/pay/card.ts" },
      { status: "A", path: "src/pay/retry.ts" },
      { status: "A", path: "src/pay/card.test.ts" },
    ],
    { files, read: (path) => sources[path] ?? null, ignore: (path) => path.includes(".test.") },
  );
  assert.deepEqual(
    built.nodes.map(({ label, kind }) => [label, kind]),
    [
      ["src/web/Pay.tsx", "new"],
      ["src/routes/pay.ts", "changed"],
      ["src/pay/card.ts", "changed"],
      ["src/pay/retry.ts", "new"],
      ["src/audit/log.ts", "reused"],
    ],
  );
  const drift = driftOf(plannedDesign(PLAN), built);
  assert.deepEqual(drift.unplanned, [{ path: "src/pay/retry.ts", kind: "new" }]);
  assert.deepEqual(drift.untouched, [{ path: "src/pay/legacy.ts", kind: "removed" }]);
  assert.deepEqual(drift.otherwise, [{ path: "src/pay/card.ts", planned: "new", built: "changed" }]);
  // An import between two files the plan drew, with no arrow between them there.
  assert.deepEqual(drift.links, [{ from: "src/web/Pay.tsx", to: "src/pay/card.ts" }]);
  assert.equal(asPlanned(drift), false);
  assert.equal(asPlanned(driftOf(built, built)), true);
  const report = designReport(plannedDesign(PLAN), built);
  for (const part of ["### As planned", "```mermaid\nflowchart LR", "### As built", "### Where the branch left the plan"]) {
    assert.ok(report.includes(part), part);
  }
  assert.match(report, /`src\/pay\/legacy\.ts` was planned as removed, and the branch did not touch it\./);

  // The brief says whether the design was approved, and where the branch left it.
  const job = { issue: 7, title: "Pay by card", branch: "feat/7-card", risk: "high", round: 1, roundLimit: 3 };
  const text = brief({ ...job, design: "review", designApproved: true, designWhy: "the issue asks for it" }, () => null, {
    designs: { planned: plannedDesign(PLAN), built },
  });
  assert.match(text, /## The design\n\nThe developer approved the planned design before the build \(the issue asks for it\)\./);
  assert.match(text, /`src\/pay\/retry\.ts` is new, and the plan did not draw it\./);
  assert.doesNotMatch(brief(job, () => null), /## The design/);

  // A rule an agent challenged waits for the developer in the brief, from the plan and the reviews.
  const challenged = brief({ ...job, round: 2, reviewers: { architecture: "opus", code: "opus" } }, (file) =>
    ({
      "plan.md": "PLAN: READY\n\n## Challenges\n\nADR-0003 keeps carts in the browser; the server would serve both devices.\n",
      "round-1/review-architecture.md": "VERDICT: PASS\n\n## Challenges\n\n`web/** may not import shared/**` forces a copy of the money type.\n",
      "round-2/review-code.md": "VERDICT: PASS\n\n## Challenges\n\nNone.\n",
    })[file] ?? null,
  );
  assert.match(
    challenged,
    /## Rules challenged\n\nEach holds until you change it[^\n]*\n\n\*\*From the plan:\*\*\n\nADR-0003 keeps carts[^\n]*\n\n\*\*From the architecture review:\*\*\n\n`web\/\*\* may not import/,
  );
  assert.doesNotMatch(challenged, /From the code review:\*\*\n\nNone/);
  assert.doesNotMatch(brief(job, () => null), /## Rules challenged/);
});
