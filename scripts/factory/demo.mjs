// Made-up jobs for the dashboard's demo, to see its themes without a factory run:
//
//   FACTORY_DEMO=1 node scripts/factory/dashboard.mjs
//
// A few jobs stand still, waiting on the developer or finished; the others move along the line every
// few seconds and start again, so a theme's floor can be watched at work.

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
  return {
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
    answer: null,
    tokens: null,
    served: null,
    rounds: [],
    ...fields,
  };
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
  return job(issue, title, {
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
      question:
        "1. Should a partial refund show as its own line, or change the order's total?\n2. Which date format: the shop's locale or ISO 8601?",
      tokens: tokens(9000),
    }),
    job(127, "Merge duplicate customer accounts", {
      stage: "needs-human",
      round: 3,
      risk: "high",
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
      question:
        "AC-03 says merged accounts keep **both** order histories, but the payment provider allows one customer id per card. Keep the older id, or ask the provider to move the cards?",
      tokens: tokens(182000),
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
