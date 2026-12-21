// Made-up jobs for the dashboard's demo, to see its themes without a factory run:
//
//   FACTORY_DEMO=1 node scripts/factory/dashboard.mjs
//
// A few jobs stand still, waiting on the developer or finished; the others move along the line every
// few seconds and start again, so a theme's floor can be watched at work.
import { signalOf } from "./activity.mjs";
import { builtDesign, driftOf, plannedDesign } from "./design.mjs";
import { byStage } from "./numbers.mjs";
import { controlsFor, stoppedIn } from "./pipeline.mjs";

const STEP_MS = 7000;
const MINUTE = 60_000;
const ISSUES = "https://github.com/example/shop/issues";
const PULLS = "https://github.com/example/shop/pull";

const tokens = (written) => ({ written, read: written * 6, cached: written * 20 });

const round = (gate, reviews, verify = null) => ({ gate, reviews, verify });
const REVIEWERS = { code: null, architecture: null };
const pending = (more = {}) => round("PASS", { ...REVIEWERS, ...more });

/** A job's fields, with what the board reads filled in. */
function job(issue, title, fields) {
  const filled = {
    issue,
    title,
    issueUrl: `${ISSUES}/${issue}`,
    stage: "intake",
    round: 0,
    roundLimit: 3,
    why: null,
    url: null,
    risk: "low",
    branch: null,
    history: [],
    bugs: [],
    conflicts: false,
    comments: [],
    test: null,
    question: null,
    context: null,
    answer: null,
    tokens: null,
    served: null,
    rounds: [],
    request: null,
    activity: [],
    ...fields,
  };
  return {
    controls: controlsFor(filled),
    again: filled.resume ?? stoppedIn(filled),
    stages: byStage({ history: filled.history, tokens: spread(filled) }),
    ...filled,
  };
}

/** How a demo job's tokens would split between its agents, by the stages it went through. */
const SHARES = { intake: 0.05, planner: 0.1, builder: 0.45, "reviewer-code": 0.25, verifier: 0.07, tester: 0.08 };
const AT = { intake: "intake", planner: "plan", builder: "build", "reviewer-code": "review", verifier: "verify", tester: "test" };
function spread({ tokens: counted, history: moves }) {
  if (!counted) return [];
  const agents = Object.keys(SHARES).filter((agent) => moves.some(({ stage }) => stage === AT[agent]));
  const whole = agents.reduce((sum, agent) => sum + SHARES[agent], 0);
  return agents.map((agent) => ({ agent, written: Math.round((counted.written * SHARES[agent]) / whole) }));
}

/** A history that ended `ago` ms before now, one stage every `every` ms. */
function history(stages, now, ago, every = 9 * MINUTE) {
  const start = now - ago - (stages.length - 1) * every;
  return stages.map(([stage, number = 0, why = null], index) => ({
    stage,
    round: number,
    why,
    at: new Date(start + index * every).toISOString(),
  }));
}

// ---- What the agents of a moving job are doing -------------------------------------------------

/** The files each moving job works on: the main one, a second, and its test. */
const FILES = {
  141: ["src/invoices/export.ts", "src/invoices/csv.ts", "tests/invoices/export.test.ts"],
  152: ["src/settings/SettingsPage.tsx", "src/settings/theme.css", "tests/settings/theme.test.ts"],
  158: ["src/auth/rate-limit.ts", "src/auth/routes.ts", "tests/auth/rate-limit.test.ts"],
};

const step = (kind, text, error = null) => ({ kind, text, error });
const SCRIPTS = {
  intake: ([main]) => [
    step("read", "issue.md"),
    step("search", `"${main.split("/")[1]}" in docs/specs`),
    step("read", "docs/desired/requirements.md"),
    step("say", "Every criterion can be tested as written. It touches one module and no stored data."),
    step("write", "intake.md"),
  ],
  planner: ([main, second, test]) => [
    step("read", "intake.md"),
    step("read", main),
    step("search", `"export function" in ${second}`),
    step("read", test),
    step("say", "Each criterion maps to one function and one test; no migration."),
    step("write", "plan.md"),
  ],
  builder: ([main, second, test]) => [
    step("read", "plan.md"),
    step("read", main),
    step("edit", main),
    step("edit", second),
    step("write", test),
    step("run", `npm test -- ${test}`, "1 failed: expected a header row"),
    step("edit", main),
    step("run", `npm test -- ${test}`),
    step("run", "npm run lint"),
    step("run", 'git commit -am "Build round"'),
    step("write", "build.md"),
  ],
  reviewer: ([main, second, test]) => [
    step("run", "git diff origin/main...HEAD --stat"),
    step("read", main),
    step("read", second),
    step("read", test),
    step("say", "The change does what the plan says; nothing to send back."),
    step("write", "review.md"),
  ],
  // The demo's stuck agent: it runs the same failing test again and again.
  looping: ([main, , test]) => [
    step("read", main),
    step("run", `npm test -- ${test}`, "Timeout: the limiter never resets"),
    step("read", main),
    step("run", `npm test -- ${test}`, "Timeout: the limiter never resets"),
    step("run", `npm test -- ${test}`, "Timeout: the limiter never resets"),
    step("run", `npm test -- ${test}`, "Timeout: the limiter never resets"),
  ],
  verifier: ([main, , test]) => [
    step("read", "plan.md"),
    step("read", "round-2/checks.md"),
    step("run", `npm test -- ${test}`),
    step("read", main),
    step("say", "Each criterion has its evidence."),
    step("write", "handover.md"),
  ],
  tester: () => [
    step("fetch", "https://test.example.com/settings"),
    step("use", "browser: switch the theme to dark"),
    step("say", "The settings page follows the system theme, and keeps the choice."),
    step("write", "test.md"),
  ],
  analyst: () => [step("read", "numbers.md"), step("read", "round-1/review-code.md"), step("write", "performance.md")],
};
const AGENTS = { intake: "intake", plan: "planner", build: "builder", verify: "verifier", test: "tester", analysis: "analyst" };

/**
 * What a moving job's agents do in the stage it is in: one more step a second, from `start`. A
 * reviewer whose verdict is in has finished.
 */
function demoActivity({ issue, stage, round: number, rounds }, start, now) {
  const files = FILES[issue];
  const pending = rounds.at(-1)?.reviews ?? {};
  const agents =
    stage === "review"
      ? Object.entries(pending).map(([lens, verdict]) => [`reviewer-${lens}`, verdict !== null])
      : AGENTS[stage]
        ? [[AGENTS[stage], false]]
        : [];
  return agents.map(([agent, done]) => {
    const looping = issue === 158 && agent === "reviewer-security";
    const script = SCRIPTS[looping ? "looping" : agent.startsWith("reviewer-") ? "reviewer" : agent](files);
    const shown = done || looping ? script.length : Math.min(script.length - 1, 2 + Math.floor((now - start) / 1000));
    const steps = script.slice(0, shown).map((one, index) => ({
      ...one,
      at: new Date(start + index * 900).toISOString(),
      running: !done && index === shown - 1 && one.kind !== "say" && !one.error,
    }));
    const made = { agent, round: number, started: new Date(start).toISOString(), updated: steps.at(-1)?.at, finished: done, steps };
    return { ...made, count: steps.length, signal: signalOf(made, now) };
  });
}

/**
 * A job that moves: each step is [stage, round, rounds so far], and it takes the step that `now`
 * has reached, `offset` steps into its loop.
 */
function moving(issue, title, steps, now, offset, more = {}) {
  const tick = Math.floor(now / STEP_MS) + offset;
  const at = tick % steps.length;
  const passed = steps.slice(0, at + 1);
  const stepStart = Math.floor(now / STEP_MS) * STEP_MS;
  const moves = passed.map(([stage, number], index) => ({
    stage,
    round: number,
    why: null,
    at: new Date(stepStart - (at - index) * STEP_MS).toISOString(),
  }));
  const [stage, number, rounds] = passed.at(-1);
  const activity = demoActivity({ issue, stage, round: number, rounds }, stepStart, now);
  return job(issue, title, {
    activity,
    stage,
    round: number,
    rounds,
    why: stage === "build" && number > 1 ? "a reviewer asked for changes" : "moving along",
    history: moves,
    tokens: tokens(4000 + at * 3500),
    branch: `feat/${issue}-demo`,
    ...(["handed-over", "merged", "test", "analysis", "delivered"].includes(stage) && {
      url: `${PULLS}/${issue + 400}`,
    }),
    ...more,
  });
}

const changes = round("PASS", { code: "CHANGES", architecture: "PASS" });
const ready = round("PASS", { code: "PASS", architecture: "PASS" }, "READY");
const CSV_STEPS = [
  ["intake", 0, []],
  ["plan", 0, []],
  ["build", 1, []],
  ["gate", 1, []],
  ["review", 1, [pending()]],
  ["review", 1, [pending({ architecture: "PASS" })]],
  ["build", 2, [changes]],
  ["gate", 2, [changes]],
  ["review", 2, [changes, pending()]],
  ["verify", 2, [changes, pending({ code: "PASS", architecture: "PASS" })]],
  ["hand-over", 2, [changes, ready]],
  ["handed-over", 2, [changes, ready]],
  ["handed-over", 2, [changes, ready]],
];

const passed = [round("PASS", { code: "PASS", architecture: "PASS", interface: "PASS" }, "READY")];
const DARK_STEPS = [
  ["intake", 0, []],
  ["plan", 0, []],
  ["build", 1, []],
  ["gate", 1, []],
  ["review", 1, [pending({ interface: null })]],
  ["verify", 1, [round("PASS", { code: "PASS", architecture: "PASS", interface: "PASS" })]],
  ["hand-over", 1, passed],
  ["handed-over", 1, passed],
  ["merged", 1, passed],
  ["test", 1, passed],
  ["analysis", 1, passed],
  ["delivered", 1, passed],
  ["delivered", 1, passed],
];

const EARLIER = [
  round("FAIL", {}),
  round("PASS", { code: "CHANGES", architecture: "PASS", security: "CHANGES" }),
];
const fresh = (gate = null) => round(gate, { code: null, architecture: null, security: null });
const LIMIT_STEPS = [
  ["build", 3, [...EARLIER, fresh()]],
  ["gate", 3, [...EARLIER, fresh()]],
  ["review", 3, [...EARLIER, fresh("PASS")]],
  ["review", 3, [...EARLIER, round("PASS", { code: "PASS", architecture: null, security: null })]],
  ["review", 3, [...EARLIER, round("PASS", { code: "PASS", architecture: "PASS", security: null })]],
];

/** Every demo job as the board reads it, at `now`. */
export function demoJobs(now = Date.now()) {
  return [
    moving(141, "Export invoices as CSV", CSV_STEPS, now, 0, { risk: "medium" }),
    moving(152, "Dark mode for the settings page", DARK_STEPS, now, 5),
    moving(158, "Rate-limit the sign-in endpoint", LIMIT_STEPS, now, 0, {
      risk: "high",
      roundLimit: 3,
    }),
    job(133, "Show refunds on the order page", {
      stage: "needs-info",
      why: "intake has questions",
      history: history([["intake"], ["needs-info", 0, "intake has questions"]], now, 42 * MINUTE),
      question: [
        "1. Should a partial refund show as its own line, or change the order's total?",
        "   - **Recommended:** its own line under the total: the total stays what the customer paid.",
        "   - a new total: the order shows what it costs after the refund.",
        "2. Which date format for the refund?",
        "   - **Recommended:** the shop's locale, as every other date on the page.",
        "   - ISO 8601, as in the CSV export.",
      ].join("\n"),
      context: {
        file: "intake.md",
        issue: "> As a support agent I want to see refunds on the order page,\n> so that I can answer a customer without opening the payment provider.\n>\n> AC-01: each refund shows with its amount and date.",
      },
      tokens: tokens(9000),
    }),
    job(127, "Merge duplicate customer accounts", {
      stage: "needs-human",
      round: 3,
      risk: "high",
      design: "review",
      designWhy: "the project reviews the design of every high risk change",
      designApproved: true,
      why: "the verifier escalated: round-3/handover.md, in the last of 3 rounds",
      history: history(
        [["intake"], ["plan"], ["build", 1], ["gate", 1], ["review", 1], ["build", 2], ["gate", 2],
          ["review", 2], ["build", 3], ["gate", 3], ["review", 3], ["verify", 3], ["needs-human", 3]],
        now,
        2 * 60 * MINUTE,
        6 * MINUTE,
      ),
      rounds: [
        round("PASS", { code: "CHANGES", architecture: "PASS", security: "CHANGES" }),
        round("PASS", { code: "PASS", architecture: "PASS", security: "CHANGES" }),
        round("PASS", { code: "PASS", architecture: "PASS", security: "PASS" }, "ESCALATE"),
      ],
      question: [
        "1. AC-03 says merged accounts keep **both** order histories, but the payment provider allows one customer id per card. Which id do the cards keep?",
        "   - **Recommended:** the older account's id: no call to the provider, and its history stays first.",
        "   - the newer account's id: the provider moves the cards, one call per card.",
        "   - neither: stop, and open a decision issue for the product owner.",
      ].join("\n"),
      context: {
        file: "round-3/handover.md",
        issue: "> Merge two customer accounts that belong to the same person.\n>\n> AC-03: the merged account keeps both order histories.",
      },
      tokens: tokens(182000),
    }),
    job(160, "Saved carts across devices", {
      stage: "needs-design",
      risk: "medium",
      design: "review",
      designWhy: "intake found the change structural",
      why: "the planned design waits for you: plan.md",
      branch: "feat/160-saved-carts",
      history: history([["intake"], ["plan"], ["needs-design", 0, "the planned design waits for you"]], now, 9 * MINUTE),
      tokens: tokens(21000),
    }),
    job(146, "Bulk-edit product prices", {
      stage: "paused",
      round: 1,
      resume: "build",
      risk: "medium",
      why: "paused on the dashboard",
      branch: "feat/146-bulk-prices",
      history: history(
        [["intake"], ["plan"], ["build", 1], ["paused", 1, "paused on the dashboard"]],
        now,
        18 * MINUTE,
      ),
      tokens: tokens(15000),
    }),
    job(120, "Coupon codes are case-insensitive", {
      stage: "handed-over",
      round: 1,
      url: `${PULLS}/520`,
      branch: "fix/120-coupon-case",
      history: history(
        [["intake"], ["plan"], ["build", 1], ["gate", 1], ["review", 1], ["verify", 1],
          ["hand-over", 1], ["handed-over", 1]],
        now,
        25 * MINUTE,
      ),
      rounds: [round("PASS", { code: "PASS", architecture: "PASS" }, "READY")],
      comments: [
        {
          author: "rosa",
          place: "src/coupons.ts",
          url: `${PULLS}/520#discussion_r1`,
          body: "Trim spaces too: people paste codes from emails.",
        },
      ],
      tokens: tokens(31000),
    }),
    job(118, "Remember the last delivery address", {
      stage: "merged",
      round: 1,
      url: `${PULLS}/518`,
      served: "4be21c9",
      history: history(
        [["intake"], ["plan"], ["build", 1], ["gate", 1], ["review", 1], ["verify", 1],
          ["hand-over", 1], ["handed-over", 1], ["merged", 1]],
        now,
        12 * MINUTE,
      ),
      rounds: [round("PASS", { code: "PASS", architecture: "PASS" }, "READY")],
      tokens: tokens(27000),
    }),
    ...[
      [109, "Search orders by customer email", 50],
      [104, "Paginate the product list", 3 * 60],
      [101, "Fix the totals rounding on receipts", 20 * 60],
    ].map(([issue, title, ago]) =>
      job(issue, title, {
        stage: "delivered",
        round: 1,
        why: "tested on the test environment",
        url: `${PULLS}/${issue + 400}`,
        history: history(
          [["intake"], ["plan"], ["build", 1], ["review", 1], ["merged", 1], ["test", 1],
            ["analysis", 1], ["delivered", 1]],
          now,
          ago * MINUTE,
        ),
        rounds: [round("PASS", { code: "PASS", architecture: "PASS" }, "READY")],
        test: "PASS",
        tokens: tokens(24000),
      }),
    ),
    job(99, "Gift wrapping option", {
      stage: "dropped",
      why: "its pull request was closed without a merge",
      history: history([["intake"], ["plan"], ["dropped"]], now, 26 * 60 * MINUTE),
    }),
  ];
}

// ---- The files behind the demo's review briefs -------------------------------------------------

const PASSED = (notes = "") => `VERDICT: PASS\n\n## Findings\n\nNone.\n\n## Notes\n\n${notes}\n`;

/** The files the agents would have written, for the demo's jobs that show a brief. */
const FOLDERS = {
  120: {
    "intake.md":
      "INTAKE: READY\nRISK: low\n\n## Why\n\nOne lookup in `src/coupons.ts` changes; nothing else reads a code.\n",
    "plan.md":
      "PLAN: READY\n\n## Limits\n\n- Codes already stored keep their case: only the lookup changes.\n\n## Assumptions\n\n- Case is compared with the locale-independent `toUpperCase()`, as codes are ASCII.\n",
    "round-1/checks.md":
      "GATE: PASS\nCOMMIT: 3f9a1c2\nSURFACES: none\n\n| Check | Result | Seconds |\n| --- | --- | --- |\n| `npm run lint` | pass | 12 |\n| `npm test --workspace apps/api` | pass | 48 |\n\n## Requirements this change touches\n\n- COUP-004 (rewritten): a code matches whatever its case. Its 2 tests passed.\n",
    "round-1/review-code.md": PASSED("`findCoupon` is also called by the admin search, which now matches any case too: intended, and covered by `coupons.test.ts:88`."),
    "round-1/review-architecture.md": PASSED(""),
    "round-1/handover.md":
      "HANDOVER: READY\n\n## Criteria\n\n| Criterion | Evidence | Verified |\n| --- | --- | --- |\n| AC-01 `SPRING10` and `spring10` give the same discount | `coupons.test.ts:41` fails on main, passes here | yes |\n| AC-02 An unknown code still says so | `coupons.test.ts:57` | yes |\n\n## For the developer\n\nOne line changes the lookup, `src/coupons.ts:23`. Read the admin search note: it matches any case now too.\n",
  },
  127: {
    "intake.md":
      "INTAKE: READY\nRISK: high\n\n## Why\n\nMerging moves orders, addresses and payment methods between accounts, and cannot be undone by the customer.\n",
    "plan.md":
      "PLAN: READY\n\n## Limits\n\n- No merge in the admin's bulk tools: one pair of accounts at a time.\n\n## Assumptions\n\n- The account kept is the older one, unless the developer says otherwise.\n",
    "round-1/checks.md": "GATE: PASS\nCOMMIT: 1aa0e4f\nSURFACES: security\n",
    "round-1/review-code.md":
      "VERDICT: CHANGES\n\n## Findings\n\n1. `src/accounts/merge.ts:61` — orders move before the transaction opens: a failure halfway leaves them split between the accounts. `npm test -- merge.partial` shows 3 orders left behind.\n",
    "round-1/review-architecture.md": PASSED(""),
    "round-1/review-security.md":
      "VERDICT: CHANGES\n\n## Findings\n\n1. `src/routes/accounts.ts:140` — any signed-in user can merge two accounts by id, theirs or not. The route needs the support role.\n",
    "round-2/build.md":
      "BUILD: READY\n\n## Done\n\n- The merge runs in one transaction, `merge.ts:44-90`; `merge.partial` passes.\n- The route requires the support role, with a test for a customer refused.\n",
    "round-2/checks.md": "GATE: PASS\nCOMMIT: 7c2d9b0\nSURFACES: security\n",
    "round-2/review-code.md": PASSED(""),
    "round-2/review-architecture.md": PASSED(""),
    "round-2/review-security.md":
      "VERDICT: CHANGES\n\n## Findings\n\n1. `src/accounts/merge.ts:102` — the audit entry names the account kept, not the one merged into it: nobody could tell afterwards which account disappeared.\n",
    "round-3/build.md":
      "BUILD: READY\n\n## Done\n\n- The audit entry names both accounts, `merge.ts:102`, with a test.\n",
    "round-3/checks.md": "GATE: PASS\nCOMMIT: 9e41b7d\nSURFACES: security\n",
    "round-3/review-code.md": PASSED(""),
    "round-3/review-architecture.md": PASSED("`merge.ts` is 240 lines now; splitting the moves per kind would read better later."),
    "round-3/review-security.md": PASSED("The support role is checked on the server; the page hides the button too."),
    "round-3/handover.md":
      "HANDOVER: ESCALATE\n\n## Criteria\n\n| Criterion | Evidence | Verified |\n| --- | --- | --- |\n| AC-01 Orders of both accounts show on the kept one | `merge.test.ts:30` | yes |\n| AC-02 Only support staff can merge | `accounts.routes.test.ts:212` | yes |\n| AC-03 Both order histories are kept | — | no: the payment provider allows one customer id per card |\n\n## For the developer\n\nAC-03 needs a decision, below. Everything else is verified; start with `merge.ts:44`, the transaction.\n",
  },
};

const CHANGES = {
  120: [
    { path: "src/coupons.ts", added: 2, removed: 1 },
    { path: "src/coupons.test.ts", added: 24, removed: 0 },
    { path: "docs/specs/coupons.md", added: 3, removed: 2 },
  ],
  127: [
    { path: "src/accounts/merge.ts", added: 240, removed: 0 },
    { path: "src/routes/accounts.ts", added: 18, removed: 2 },
    { path: "src/accounts/merge.test.ts", added: 186, removed: 0 },
    { path: "src/routes/accounts.routes.test.ts", added: 41, removed: 0 },
  ],
};

/** A demo job's files, as the brief reads them, and the files its branch changes, or null. */
export const demoFolder = (issue) => {
  const files = FOLDERS[issue];
  return files ? { read: (file) => files[file] ?? null, files: CHANGES[issue] } : null;
};

// ---- Eight weeks of made-up jobs, for the numbers page -----------------------------------------

/** The same numbers every time: a small generator with a fixed seed. */
function seeded(seed) {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2 ** 31;
    return state / 2 ** 31;
  };
}

const LENSES = ["code", "architecture", "security", "interface"];

/** Finished and running jobs over the last eight weeks, as the numbers read them. */
export function demoHistory(now = Date.now()) {
  const random = seeded(7);
  const jobs = [];
  for (let week = 7; week >= 0; week -= 1) {
    const count = 3 + Math.floor(random() * 4) + (7 - week > 4 ? 1 : 0);
    for (let n = 0; n < count; n += 1) {
      let at = now - week * 7 * 24 * 60 * MINUTE - random() * 5 * 24 * 60 * MINUTE;
      if (at > now - 6 * 60 * MINUTE) at = now - 6 * 60 * MINUTE;
      const history = [];
      const tokens = [];
      const rounds = [];
      const step = (stage, round, minutes) => {
        history.push({ stage, round, at: new Date(at).toISOString() });
        at += minutes * MINUTE;
      };
      const spend = (agent, round, written) => tokens.push({ agent, round, written });
      step("intake", 0, 4 + random() * 6);
      spend("intake", 0, 3000 + random() * 6000);
      if (random() < 0.25) step("needs-info", 0, 60 + random() * 400);
      step("plan", 0, 6 + random() * 10);
      spend("planner", 0, 6000 + random() * 9000);
      const lenses = LENSES.filter((lens, index) => index < 2 || random() < 0.35);
      const total = random() < 0.55 ? 1 : random() < 0.7 ? 2 : 3;
      for (let round = 1; round <= total; round += 1) {
        step("build", round, 15 + random() * 30);
        spend("builder", round, 14000 + random() * 26000);
        const gate = round < total && random() < 0.3 ? "FAIL" : "PASS";
        step("gate", round, 5 + random() * 10);
        const reviews = {};
        if (gate === "PASS") {
          step("review", round, 8 + random() * 12);
          for (const lens of lenses) {
            spend(`reviewer-${lens}`, round, 4000 + random() * 7000);
            reviews[lens] = round < total && random() < (lens === "security" ? 0.7 : 0.4) ? "CHANGES" : "PASS";
          }
          if (round < total && Object.values(reviews).every((v) => v === "PASS")) reviews.code = "CHANGES";
        }
        rounds.push({ gate, reviews });
      }
      if (random() < 0.12) step("needs-human", total, 90 + random() * 300);
      step("verify", total, 6 + random() * 8);
      spend("verifier", total, 5000 + random() * 5000);
      step("hand-over", total, 3);
      step("handed-over", total, 120 + random() * 900);
      if (at < now) {
        step("merged", total, 20 + random() * 60);
        step("test", total, 10 + random() * 15);
        spend("tester", total, 8000 + random() * 8000);
        step("analysis", total, 4);
        spend("analyst", total, 3000);
        step("delivered", total, 0);
      }
      jobs.push({
        history: history.filter((entry) => Date.parse(entry.at) <= now),
        tokens: tokens.map((one) => ({ ...one, written: Math.round(one.written) })),
        rounds,
      });
    }
  }
  return jobs;
}

// ---- The designs behind the demo's jobs ---------------------------------------------------------

const mermaid = (lines) => `PLAN: READY\n\n## Design\n\n\`\`\`mermaid\n${lines.join("\n")}\n\`\`\`\n`;
const imports = (...paths) => paths.map((path) => `import { x } from "${path}";`).join("\n");

/** What each demo job's planner drew, and what its branch would have: its changes and their imports. */
const DESIGNS = {
  160: {
    record: `# Saved carts live on the server

Status: Accepted
Issue: #160

## Context

A cart lives in the browser's storage today, so a customer who signs in on another device finds it
empty, and support cannot see what was in it.

## Decision

The API keeps one cart per customer, in a table of its own. The web app reads and writes it through
\`GET\` and \`PUT /cart\`, and merges the guest cart into it when the customer signs in.

## Consequences

The browser's storage holds a guest cart alone. A cart is personal data: it goes with the account
when the account is deleted.
`,
    plan: [
      "flowchart LR",
      '  login["web/src/auth/afterSignIn.ts"]:::changed -->|merges the guest cart| hook["web/src/cart/useCart.ts"]:::changed',
      '  local["web/src/cart/localCart.ts"]:::removed -.->|replaced by| hook',
      '  hook -->|GET and PUT /cart| route["api/src/routes/cart.ts"]:::new',
      '  route --> carts["api/src/cart/savedCarts.ts"]:::new',
      '  route -->|who is asking| session["api/src/auth/session.ts"]:::reused',
      '  carts -->|a row per customer| table[("api/migrations/0042_saved_carts.sql")]:::new',
    ],
  },
  127: {
    plan: [
      "flowchart LR",
      '  page["src/web/accounts/MergePage.tsx"]:::new -->|POST /accounts/merge| route["src/routes/accounts.ts"]:::changed',
      '  route -->|support role only| roles["src/auth/roles.ts"]:::reused',
      '  route --> merge["src/accounts/merge.ts"]:::new',
      '  merge -->|one transaction| db[("src/db/transaction.ts")]:::reused',
      '  merge -->|names both accounts| audit["src/audit/log.ts"]:::reused',
    ],
    changes: [
      ["A", "src/accounts/merge.ts"],
      ["A", "src/accounts/moves.ts"],
      ["M", "src/routes/accounts.ts"],
      ["M", "src/web/accounts/MergePage.tsx"],
      ["A", "src/accounts/merge.test.ts"],
    ],
    sources: {
      "src/routes/accounts.ts": imports("../accounts/merge.js", "../auth/roles.js"),
      "src/accounts/merge.ts": imports("./moves.js", "../db/transaction.js", "../audit/log.js"),
      "src/accounts/moves.ts": imports("../db/transaction.js"),
      "src/web/accounts/MergePage.tsx": imports("../api/client"),
    },
    others: ["src/auth/roles.ts", "src/db/transaction.ts", "src/audit/log.ts", "src/web/api/client.ts"],
  },
  120: {
    plan: ["flowchart LR", '  lookup["src/coupons.ts"]:::changed --> table[("src/db/coupons.ts")]:::reused'],
    changes: [["M", "src/coupons.ts"], ["A", "src/coupons.test.ts"], ["M", "docs/specs/coupons.md"]],
    sources: { "src/coupons.ts": imports("./db/coupons.js") },
    others: ["src/db/coupons.ts"],
  },
};
// The moving jobs: each draws its own files, and builds them as drawn.
for (const [issue, [main, second]] of Object.entries(FILES)) {
  const folder = (path) => path.split("/").slice(0, -1).join("/");
  const store = `${folder(main)}/repository.ts`;
  DESIGNS[issue] = {
    plan: [
      "flowchart LR",
      `  main["${main}"]:::${issue === "152" ? "changed" : "new"} --> second["${second}"]:::changed`,
      `  main --> store["${store}"]:::reused`,
    ],
    changes: [[issue === "152" ? "M" : "A", main], ["M", second]],
    sources: { [main]: imports(`./${second.split("/").at(-1)}`, "./repository.js") },
    others: [store],
  };
}

/** A demo job's designs, as the dashboard's /api/jobs/<n>/design gives them, or null. */
export function demoDesign(issue) {
  const job = demoJobs().find((one) => one.issue === issue);
  const made = DESIGNS[issue];
  if (!job) return null;
  const planned = made ? plannedDesign(mermaid(made.plan)) : null;
  const built =
    made?.changes && job.round > 0
      ? builtDesign(
          made.changes.map(([status, path]) => ({ status, path })),
          {
            files: new Set([...made.changes.map(([, path]) => path), ...made.others]),
            read: (path) => made.sources[path] ?? null,
            ignore: (path) => /\.test\.|\.md$/.test(path),
          },
        )
      : null;
  return {
    planned,
    built,
    drift: planned && built ? driftOf(planned, built) : null,
    review: job.design === "review",
    why: job.designWhy ?? null,
    approved: Boolean(job.designApproved),
    record: made?.record ?? null,
  };
}

// ---- The lessons the demo's analysts proposed -------------------------------------------------

const DEMO_LESSONS_LOG = `# Lessons for the factory

## L-001 The gate ran the browser tests for a change to documents alone

Status: applied
From: #96 lesson 1, #99 lesson 2

The gate's checks ran \`npx playwright test\` for a README change: 9 minutes for nothing. checks() now
leaves the browser tests out when only \`docs/\` and \`*.md\` change.

## L-002 Intake rated a currency change low risk

Status: rejected
From: #99 lesson 1
Why: the risk was right; the bug came from a missing criterion, which L-003 covers

Intake called the rounding change low risk, and the test environment found a wrong total.

## L-003 A criterion about money names its rounding

Status: accepted
From: #101 lesson 1

Intake asks, for a criterion with an amount, how it rounds, unless the issue says. The test after
the merge found totals off by a cent on #101.
`;

const DEMO_PERFORMANCE = {
  109: `LESSONS: 2

## Lessons

1. The planner named \`src/search/legacy.ts\` as the pattern to follow, and it was removed in
   November: the builder lost a round finding the current one. plan.md's check could refuse a
   pattern path that is not on main.
2. The receipt totals were off by a cent again in the e-mail template. Same as L-003.
`,
  104: `LESSONS: 1

## Lessons

1. The architecture review asked to move the paging into a hook, then the next round's review asked
   to move it back. A reviewer after round 1 checks only its own findings: say so in the prompt of a
   second round, not only in reviewers.md.
`,
};

/** The demo's lessons page: what its analysts proposed, and the log as the developer decided it. */
export async function demoLessons() {
  const { parseLessons, pendingLessons } = await import("./knowledge.mjs");
  const jobs = Object.entries(DEMO_PERFORMANCE).map(([issue, performance]) => ({
    issue: Number(issue),
    title: demoJobs().find((one) => one.issue === Number(issue))?.title ?? "",
    performance,
  }));
  return {
    demo: true,
    path: "docs/factory-lessons.md",
    pending: pendingLessons(jobs, DEMO_LESSONS_LOG),
    entries: parseLessons(DEMO_LESSONS_LOG),
  };
}
