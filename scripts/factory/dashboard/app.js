// The dashboard's page: the board at #board, a job at #<issue>, one of its files at #<issue>/<path>,
// and the lessons for the factory at #lessons.
import { activityView, nowLine } from "./activity.js";
import { faceFor } from "./crew.js";
import { designView } from "./design.js";
import { chip, el, inlineNodes, link, markdown, TONES, words } from "./dom.js";
import {
  ASKING,
  FINISHED,
  isRunning,
  lastMove,
  NEXT,
  STATIONS,
  stationOf,
  thousands,
} from "./line.js";
import { lessonsLink, lessonsPage } from "./lessons.js";
import { applyLook, bindLook, crewStrip, currentLook, faceNode } from "./look.js";
import { bindNotifications, markTab, notifyChanges } from "./notify.js";
import { numbersLink, numbersPage, stageList } from "./numbers.js";
import { choose, chooseRecommended, chosen, offersChoices, questionsIn } from "./questions.js";
import { bindRequirements, requirementsLink, requirementsPage } from "./requirements.js";
import { asks, bindTexts, textsLink, textsPage } from "./texts.js";

const POLL_MS = 3000;

const view = document.querySelector("#view");
const sceneHost = document.querySelector("#scene");
const count = document.querySelector("#count");
const title = document.querySelector("#title");

function duration(ms) {
  const minutes = Math.round(ms / 60_000);
  if (ms < 60_000) return `${Math.max(1, Math.round(ms / 1000))} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return hours < 48
    ? `${hours} h ${minutes % 60} min`
    : `${Math.floor(hours / 24)} d ${hours % 24} h`;
}

// ---- A job on the line -------------------------------------------------------------------------

/** How long the job spent at each station, all its visits together. */
function timeAt(job) {
  const total = {};
  job.history.forEach(({ stage, at }, index) => {
    const until = job.history[index + 1]?.at ?? new Date().toISOString();
    total[stage] = (total[stage] ?? 0) + (Date.parse(until) - Date.parse(at));
  });
  return total;
}

function verdicts(job, station) {
  if (station === "gate") return job.rounds.map((round) => round.gate);
  if (station === "verify") return job.rounds.map((round) => round.verify);
  if (station === "test") return [job.test];
  if (station !== "review") return [];
  return job.rounds.map((round) => {
    const reviews = Object.values(round.reviews);
    if (reviews.includes("CHANGES")) return "CHANGES";
    if (reviews.includes("TEXT")) return "TEXT";
    return reviews.length > 0 && reviews.every(Boolean) ? "PASS" : null;
  });
}

const DAY = new Intl.DateTimeFormat("en-GB", {
  ...{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
});

function line(job) {
  const times = timeAt(job);
  const merged = job.history.findLast(({ stage }) => stage === "merged");
  const told = (station) => {
    if (station === "merged") return merged ? DAY.format(new Date(merged.at)) : "";
    return times[station] ? duration(times[station]) : "";
  };
  const complete = job.stage === "delivered" || job.stage === "analysis";
  // A job that asks stands at the last station it reached.
  const standing =
    NEXT[job.stage] ?? job.history.findLast(({ stage }) => STATIONS.includes(stage)).stage;
  const working = STATIONS.includes(job.stage) && !NEXT[job.stage];
  const reached = STATIONS.indexOf(standing);
  return el(
    "ol",
    { className: "line" },
    STATIONS.map((station, index) => {
      let state = index < reached || complete ? "done" : "ahead";
      if (index === reached && !complete) state = working ? "now" : "held";
      const results = verdicts(job, station).filter(Boolean);
      return el(
        "li",
        { className: state },
        el("span", { className: "name" }, station),
        el("span", { className: "time" }, told(station)),
        (results.length > 0 &&
          el(
            "span",
            { className: "results" },
            results.flatMap((verdict, n) => [
              n > 0 ? ", " : "",
              el("span", { className: TONES[verdict] }, words(verdict)),
            ]),
          )) ||
          null,
      );
    }),
  );
}

/** Links to the issues of the bugs the test found: those the factory takes up, or those it left. */
function bugsFiled(job, queued, text) {
  const links = job.bugs
    .filter((bug) => bug.queued === queued)
    .flatMap(({ issue }) => [" ", link(job.issueUrl.replace(/\d+$/, issue), `#${issue}`)]);
  return links.length > 0 ? [text, ...links, "."] : [];
}

function status(job) {
  const { stage, why, round, roundLimit } = job;
  if (stage === "handed-over")
    return [
      job.conflicts
        ? "It conflicts with main. An open factory run sends it back to the builder; otherwise the next one does. "
        : "The factory is done. Someone other than the author reviews and merges. ",
      link(job.url, "Open the pull request"),
      ", or ",
      el("a", { href: `#${job.issue}/brief` }, "read its brief"),
      ".",
    ];
  if (stage === "needs-info")
    return ["Intake asked on ", link(job.issueUrl, "the issue"), ". Answer here or there."];
  if (stage === "needs-human") return [`Stopped: ${why}.`];
  if (stage === "needs-design") {
    return [
      "The planner drew the design, and it waits for you: approve it, or say what to change. ",
      el("a", { href: `#${job.issue}/design` }, "See the design"),
      ".",
    ];
  }
  if (stage === "merged" && job.served) {
    return [
      "Merged and deployed to the test environment (",
      el("code", {}, job.served),
      "). An open factory run tests it now; otherwise ",
      el("code", {}, "/factory run"),
      " does. ",
      link(job.url, "Open the pull request"),
    ];
  }
  if (stage === "merged") {
    return [
      "Merged. Once its deployment to the test environment succeeds, an open factory run tests it by itself. ",
      link(job.url, "Open the pull request"),
    ];
  }
  if (stage === "paused") {
    return [`Paused before ${job.again}. Resume it to go on; it takes no slot meanwhile.`];
  }
  if (stage === "test") return [`In test: ${why}.`];
  if (stage === "analysis") return [`Done: ${why}. Last, an agent looks back at how the job went.`];
  if (stage === "dropped") return [`Dropped: ${why}.`];
  if (stage === "delivered") {
    return [
      `Delivered: ${why}.`,
      ...bugsFiled(job, true, " Filed, and queued to fix:"),
      ...bugsFiled(job, false, " Filed, and left for you to queue with the factory label:"),
    ];
  }
  return [
    `In ${stage}${round > 0 ? `, round ${round} of ${roundLimit}` : ""}. Last: ${why ?? "started"}.`,
  ];
}

/** The job's risk and tokens and, when it is in someone's hands, for how long. */
function facts(job) {
  const since = Date.now() - Date.parse(job.history.at(-1).at);
  return [
    job.risk ? `, ${job.risk} risk` : "",
    ASKING.includes(job.stage) ? `, waiting ${duration(since)}` : "",
    job.stage === "handed-over" ? `, handed over ${duration(since)} ago` : "",
    job.tokens
      ? `, tokens: ${thousands(job.tokens.written)} written, ${thousands(job.tokens.read + job.tokens.cached)} read`
      : "",
  ].join("");
}

// ---- Answers -----------------------------------------------------------------------------------

/** What is typed for each job, kept while the page redraws under it, and why it was not saved. */
const drafts = new Map();
const refusals = new Map();

/** Redraws even when the jobs say the same, as the page's own state changed. */
function redraw() {
  shown = "";
  return refresh();
}

async function send(job) {
  try {
    const response = await fetch(`/api/jobs/${job.issue}/answer`, {
      method: "POST",
      body: drafts.get(job.issue) ?? "",
    });
    refusals.set(job.issue, response.ok ? "" : await response.text());
    if (response.ok) drafts.delete(job.issue);
  } catch {
    refusals.set(job.issue, "Not saved: the dashboard does not answer. Your text is still here.");
  }
  return redraw();
}

const ASKS = {
  "needs-info": ["Your answer", "Answer, and post it on the issue"],
  "needs-human": ["What should the factory do?", "Send to the factory"],
  "needs-design": ["What should change in the design?", "Send it back to the planner"],
  "handed-over": ["Changes to ask for", "Send to the factory"],
};

/** A button that opens the form, with the words it starts from. */
function opener(job, text, words) {
  const button = el("button", { type: "button", className: "quiet" }, text);
  button.addEventListener("click", async () => {
    drafts.set(job.issue, words);
    await redraw();
    document.querySelector(`#answer-${job.issue}`)?.focus();
  });
  return button;
}

function savedAnswer(job) {
  return el(
    "div",
    { className: "answer" },
    el(
      "p",
      {},
      "Your answer is saved. An open factory run takes it within seconds. Otherwise the next ",
      el("code", {}, "/factory run"),
      " does.",
    ),
    el("blockquote", {}, job.answer.trim()),
    opener(job, "Change it", job.answer.trim()),
  );
}

const placeOf = ({ author, place }) => `@${author}${place ? ` on ${place}` : ""}`;

/** The review's comments as the words to send. Each keeps its address, which says that it was sent. */
const asWords = (comments) =>
  `Carry out these comments of the pull request's review:\n\n${comments
    .map((one) => `${placeOf(one)} (${one.url}):\n${one.body.replace(/^/gm, "> ")}`)
    .join("\n\n")}\n`;

/** What the team wrote on the pull request, for the developer to send on or leave. */
function review(job) {
  const several = job.comments.length > 1;
  return el(
    "div",
    { className: "answer" },
    job.comments.length > 0
      ? el(
          "ul",
          { className: "comments", ariaLabel: "Comments on the pull request" },
          job.comments.map((one) =>
            el("li", {}, link(one.url, placeOf(one)), el("blockquote", {}, one.body)),
          ),
        )
      : null,
    el(
      "div",
      { className: "actions" },
      job.comments.length > 0
        ? opener(job, several ? "Send these comments" : "Send this comment", asWords(job.comments))
        : null,
      opener(job, "Ask for changes", ""),
    ),
  );
}

function answerForm(job) {
  if (!ASKS[job.stage]) return null;
  if (!drafts.has(job.issue)) {
    if (job.answer) return savedAnswer(job);
    // A pull request mostly needs its review, which is not given here.
    if (job.stage === "handed-over") return review(job);
  }
  const [label, action] = ASKS[job.stage];
  const id = `answer-${job.issue}`;
  const field = el("textarea", { id, rows: 2, required: true, maxLength: 20_000 });
  field.value = drafts.get(job.issue) ?? "";
  field.addEventListener("input", () => drafts.set(job.issue, field.value));
  const refusal = refusals.get(job.issue);
  const form = el(
    "form",
    { className: "answer" },
    el("label", { htmlFor: id }, label),
    field,
    el("button", {}, action),
    refusal ? el("p", { role: "alert" }, refusal) : null,
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    send(job);
  });
  return form;
}

// ---- Questions ---------------------------------------------------------------------------------

/** Sets the answer to one question in the job's draft, and keeps the focus on what was pressed. */
async function pick(job, draft, focus) {
  drafts.set(job.issue, draft);
  await redraw();
  document.getElementById(focus)?.focus();
}

/** The agent's questions, with the answers each offers as buttons that write the reply. */
function choices(job, questions) {
  const draft = drafts.get(job.issue) ?? "";
  const recommended = questions.some(({ options }) => options.some((one) => one.recommended));
  const all = el("button", { type: "button", className: "quiet", id: `recommended-${job.issue}` }, "Use every recommendation");
  all.addEventListener("click", () => pick(job, chooseRecommended(draft, questions), all.id));
  return [
    el(
      "ol",
      { className: "choices" },
      questions.map(({ number, text, options }) =>
        el(
          "li",
          { value: number },
          el("p", {}, inlineNodes(text)),
          options.length > 0
            ? el(
                "div",
                { className: "options", role: "group", ariaLabel: `Answers to question ${number}` },
                options.map((option, index) => {
                  const id = `choice-${job.issue}-${number}-${index}`;
                  const button = el(
                    "button",
                    { type: "button", className: "quiet option", id },
                    inlineNodes(option.text),
                    option.recommended ? el("span", { className: "tag" }, "recommended") : null,
                  );
                  button.setAttribute("aria-pressed", String(chosen(draft, number) === option.text));
                  button.addEventListener("click", () =>
                    pick(job, choose(drafts.get(job.issue) ?? "", number, option.text), id),
                  );
                  return button;
                }),
              )
            : null,
        ),
      ),
    ),
    recommended ? all : null,
  ];
}

/** The issue's own text, and the file the question is in, folded under it. */
function context(job) {
  if (!job.context) return null;
  return el(
    "details",
    { className: "context" },
    el("summary", {}, "The issue, and where this was asked"),
    job.context.issue ? markdown(job.context.issue) : null,
    el(
      "p",
      {},
      el("a", { href: `#${job.issue}/${job.context.file}` }, `Read all of ${job.context.file}`),
    ),
  );
}

/** What the job asks the developer: as choices while it takes an answer, else as written. */
function questionBlock(job) {
  if (!job.question) return null;
  const questions = questionsIn(job.question);
  const answering = ASKS[job.stage] && (drafts.has(job.issue) || !job.answer);
  return el(
    "div",
    { className: "question" },
    answering && offersChoices(questions) ? choices(job, questions) : markdown(job.question),
    context(job),
  );
}

// ---- Pause, resume, run again, drop ------------------------------------------------------------

const AGAIN = {
  plan: "Plan again",
  build: "Build again",
  gate: "Run the gate again",
  review: "Review again",
  verify: "Verify again",
  test: "Test again",
};

/** A button's words for what the developer may ask of the job. */
const controlWords = (job, asked) =>
  ({
    pause: "Pause",
    resume: `Resume ${job.again ?? ""}`.trim(),
    retry: AGAIN[job.again] ?? "Run again",
    approve: "Approve the design",
    drop: "Drop",
  })[asked];

/** When what was asked happens. */
function whenDone(job) {
  if (job.request === "pause") return "It stops before its next step.";
  if (job.request === "approve") {
    return "An open factory run starts the build within seconds; otherwise the next /factory run does.";
  }
  if (job.request === "drop" && !ASKING.includes(job.stage) && job.stage !== "paused") {
    return "It stops when its current step ends.";
  }
  return "An open factory run does it within seconds; otherwise the next /factory run does.";
}

async function ask(job, asked) {
  const key = `control-${job.issue}`;
  try {
    const response = await fetch(`/api/jobs/${job.issue}/control`, { method: "POST", body: asked });
    refusals.set(key, response.ok ? "" : await response.text());
  } catch {
    refusals.set(key, "Not saved: the dashboard does not answer.");
  }
  return redraw();
}

/**
 * The developer's hold on the job. On a card only what unblocks it shows; the job's page has them all.
 * `all` is false on a card.
 */
function controls(job, all = true) {
  const refusal = refusals.get(`control-${job.issue}`);
  const alert = refusal ? el("p", { role: "alert" }, refusal) : null;
  if (job.request) {
    const cancel = el("button", { type: "button", className: "quiet" }, "Cancel");
    cancel.addEventListener("click", () => ask(job, "cancel"));
    return el(
      "div",
      { className: "controls asked" },
      el("p", {}, `You asked: ${controlWords(job, job.request).toLowerCase()}. ${whenDone(job)} `),
      cancel,
      alert,
    );
  }
  const shown = (job.controls ?? []).filter((asked) => all || ["resume", "retry", "approve"].includes(asked));
  if (shown.length === 0) return alert;
  return el(
    "div",
    { className: "controls" },
    shown.map((asked) => {
      const button = el(
        "button",
        { type: "button", className: { drop: "quiet danger", approve: "" }[asked] ?? "quiet" },
        controlWords(job, asked),
      );
      button.addEventListener("click", () => {
        const sure =
          asked !== "drop" ||
          confirm(`Drop #${job.issue}? Its branch and worktree stay, and nothing more is done.`);
        if (sure) ask(job, asked);
      });
      return button;
    }),
    alert,
  );
}

// ---- The board ---------------------------------------------------------------------------------

/** The board's columns, each with the stages it holds. A job that asks stays where it stopped. */
const COLUMNS = [
  { name: "Intake", stages: ["intake"] },
  { name: "Plan", stages: ["plan"] },
  { name: "Build", stages: ["build", "gate"] },
  { name: "Review", stages: ["review", "verify"] },
  { name: "Pull request", stages: ["hand-over", "handed-over"] },
  { name: "On test", stages: ["merged", "test"] },
  { name: "Done", stages: ["analysis", ...FINISHED] },
];
/** How many finished jobs show before the rest fold away. */
const RECENT = 5;

const columnOf = (job) =>
  COLUMNS.find(({ stages }) => stages.includes(stationOf(job))) ?? COLUMNS[0];

/** The card's flag: whose move it is, in one tone. */
function flag(job) {
  if (job.stage === "needs-info") return ["ask", "Waiting on your answer"];
  if (job.stage === "needs-human") return ["ask", "Stopped: needs you"];
  if (job.stage === "needs-design") return ["ask", "Design to approve"];
  if (job.stage === "handed-over")
    return job.conflicts ? ["bad", "Conflicts with main"] : ["review", "Ready for review"];
  if (job.stage === "merged") {
    return job.served
      ? ["review", "Deployed: ready to test"]
      : ["idle", "Waits for the deployment"];
  }
  if (job.stage === "delivered") return ["good", "Delivered"];
  if (job.stage === "dropped") return ["idle", "Dropped"];
  if (job.stage === "paused") return ["idle", "Paused"];
  if (job.stage === "analysis") return ["work", "Looking back"];
  return ["work", "Working"];
}

/** Where in its column the job is: the station, the round, and that station's verdicts. */
function where(job) {
  const station = stationOf(job);
  const column = columnOf(job);
  const results = verdicts(job, station).filter(Boolean);
  const named = column.stages.length > 1 && STATIONS.includes(station);
  const round = job.round > 0 && ["build", "gate", "review", "verify"].includes(station);
  if (!named && !round && results.length === 0) return null;
  return el(
    "p",
    { className: "where" },
    named ? el("span", { className: "station" }, station) : null,
    round ? el("span", {}, `round ${job.round} of ${job.roundLimit}`) : null,
    // The last round's verdict; the job's page has them all.
    results.length > 0 ? chip(results.at(-1)) : null,
  );
}

/** The page's look: its theme and whether the crew's faces show. */
let look = currentLook();

/** The face of whoever has the job now, when faces show. */
function cardFace(job) {
  const face = look.faces ? faceFor(job) : null;
  return face ? faceNode(face.id, face.mood, look) : null;
}

function card(job) {
  const [tone, says] = flag(job);
  const since = duration(Date.now() - Date.parse(job.history.at(-1).at));
  const face = cardFace(job);
  return el(
    "li",
    {},
    el(
      "article",
      { className: `card ${tone}` },
      el(
        "p",
        { className: "top" },
        link(job.issueUrl, `#${job.issue}`),
        job.risk ? el("span", { className: `risk ${job.risk}` }, `${job.risk} risk`) : null,
      ),
      el("h3", {}, el("a", { href: `#${job.issue}` }, job.title)),
      el(
        "p",
        { className: "flag" },
        face ?? el("span", { className: "dot", ariaHidden: "true" }),
        `${says} · ${since}`,
      ),
      where(job),
      el(
        "p",
        { className: "status" },
        // The column and the line above already say where a working job is.
        STATIONS.includes(job.stage) && !NEXT[job.stage]
          ? `Last: ${job.why ?? "started"}.`
          : status(job),
      ),
      nowLine(job),
      questionBlock(job),
      answerForm(job),
      controls(job, false),
      job.tokens
        ? el(
            "p",
            { className: "tokens" },
            `${thousands(job.tokens.written)} written, ${thousands(job.tokens.read + job.tokens.cached)} read`,
          )
        : null,
    ),
  );
}

/** Jobs that wait on someone come first, then the longest waiting. */
const order = (a, b) =>
  Number(ASKING.includes(b.stage)) - Number(ASKING.includes(a.stage)) || lastMove(a) - lastMove(b);

/** Whether the older finished jobs are shown, kept while the page redraws. */
let olderShown = false;

function column({ name }, jobs) {
  const done = name === "Done";
  // Finished jobs, the last to finish first.
  const sorted = jobs.toSorted(done ? (a, b) => lastMove(b) - lastMove(a) : order);
  const shown = done && !olderShown ? sorted.slice(0, RECENT) : sorted;
  const hidden = sorted.length - shown.length;
  const asking = jobs.filter((job) => ASKING.includes(job.stage)).length;
  let more = null;
  if (done && sorted.length > RECENT) {
    more = el(
      "button",
      { type: "button", className: "quiet more" },
      olderShown ? "Show fewer" : `Show ${hidden} older`,
    );
    more.addEventListener("click", () => {
      olderShown = !olderShown;
      redraw();
    });
  }
  return el(
    "section",
    { className: jobs.length === 0 ? "column empty-column" : "column", ariaLabel: name },
    el(
      "h2",
      {},
      name,
      " ",
      el("span", { className: "count" }, String(jobs.length)),
      asking > 0 ? [" ", el("span", { className: "asking" }, `${asking} for you`)] : null,
    ),
    jobs.length === 0
      ? el("p", { className: "none" }, "None")
      : el("ol", { className: "cards" }, shown.map(card)),
    more,
  );
}

function board(jobs, texts, requirements, factory, lessons) {
  const descriptions = textsLink(texts);
  const { labels, requireReady } = factory;
  const hint =
    jobs.length === 0
      ? el(
          "p",
          { className: "hint" },
          "Nothing on the line. Assign yourself an issue",
          requireReady ? [" labelled ", el("code", {}, labels.ready)] : null,
          ", add the label ",
          el("code", {}, labels.factory),
          ", and type ",
          el("code", {}, "/factory run"),
          ".",
        )
      : null;
  const groups = COLUMNS.map((one) => [one, jobs.filter((job) => columnOf(job) === one)]);
  const lanes = el(
    "div",
    { className: "board", ariaLabel: "Jobs by stage", role: "region", tabIndex: 0 },
    groups.map(([one, group]) => column(one, group)),
  );
  // An empty column keeps its place on the line, narrow; on a phone a full column fills the screen.
  const widths = (full, empty) =>
    groups.map(([, group]) => (group.length > 0 ? full : empty)).join(" ");
  lanes.style.setProperty("--lanes", widths("minmax(13rem, 1fr)", "minmax(7rem, 0.4fr)"));
  lanes.style.setProperty("--phone-lanes", widths("80vw", "7rem"));
  const crew = look.faces ? crewStrip(jobs, look) : null;
  return [hint, crew, lanes, descriptions, requirementsLink(requirements), numbersLink(), lessonsLink(lessons)].filter(
    Boolean,
  );
}

/** Under a theme's floor: the jobs that wait on the developer, as cards to answer them on. */
function tray(jobs, texts, requirements, scene, lessons) {
  const yours = jobs
    .filter(
      (job) =>
        ASKING.includes(job.stage) ||
        job.stage === "handed-over" ||
        (job.stage === "merged" && job.served),
    )
    .toSorted(order);
  const { title, calm } = scene.tray;
  return [
    el(
      "section",
      { className: "tray", ariaLabel: title },
      el("h2", {}, title, " ", el("span", { className: "count" }, String(yours.length))),
      yours.length > 0
        ? el("ol", { className: "cards" }, yours.map(card))
        : el("p", { className: "none" }, calm),
    ),
    textsLink(texts),
    requirementsLink(requirements),
    numbersLink(),
    lessonsLink(lessons),
  ].filter(Boolean);
}

// ---- A job's page ------------------------------------------------------------------------------

const nameOf = (path) =>
  path
    .split("/")
    .at(-1)
    .replace(/\.md$/, "")
    .replace(/^review-/, "review: ");

/** Stages in which the review brief is what the developer opens a job for. */
const BRIEF_FIRST = ["needs-human", "handed-over", "merged", "test", "analysis", "delivered"];

/** The brief, with a button that copies it, to paste into the pull request or a message. */
function briefView(text) {
  const copy = el("button", { type: "button", className: "quiet", id: "copy-brief" }, "Copy as Markdown");
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = "Copied";
    } catch {
      copy.textContent = "The browser refused to copy";
    }
  });
  return [el("div", { className: "brief-tools" }, copy), markdown(text)];
}

async function jobPage(job, wanted) {
  const listed = await (await fetch(`/api/jobs/${job.issue}/files`)).json();
  const briefed = job.round > 0;
  // Once there is a plan, its design is a page of its own, beside the brief.
  const planned = job.history.some(({ stage }) => stage === "plan") && job.stage !== "plan";
  const files = [
    ...(briefed ? [{ path: "brief", verdict: null }] : []),
    ...(planned ? [{ path: "design", verdict: null }] : []),
    ...listed,
  ];
  const open =
    files.find((file) => file.path === wanted) ??
    (job.stage === "needs-design" ? files.find((file) => file.path === "design") : null) ??
    (briefed && BRIEF_FIRST.includes(job.stage) ? files[0] : null) ??
    files.findLast((file) => file.path.endsWith(".md"));
  const address = {
    brief: `/api/jobs/${job.issue}/brief`,
    design: `/api/jobs/${job.issue}/design`,
  }[open.path] ?? `/api/jobs/${job.issue}/files/${encodeURI(open.path)}`;
  const response = await fetch(address);
  const text = open.path === "design" ? null : await response.text();
  const design = open.path === "design" && response.ok ? await response.json() : null;
  const folders = Map.groupBy(files, ({ path }) =>
    path.includes("/") ? path.split("/")[0] : "job",
  );
  return [
    el("p", { className: "back" }, el("a", { href: "#board" }, "All jobs")),
    el(
      "section",
      {},
      el("h2", {}, job.title),
      el(
        "p",
        { className: "meta" },
        link(job.issueUrl, `Issue #${job.issue}`),
        job.url ? [", ", link(job.url, "pull request")] : "",
        facts(job),
        job.branch ? [", ", el("code", {}, job.branch)] : "",
      ),
      line(job),
      el("p", { className: "status" }, status(job)),
      activityView(job, duration),
      questionBlock(job),
      answerForm(job),
      controls(job),
      stageList(job),
    ),
    el(
      "div",
      { className: "folder" },
      el(
        "nav",
        { ariaLabel: "Files of the job" },
        [...folders].flatMap(([folder, list]) => [
          el("h3", {}, folder.replace("-", " ")),
          el(
            "ul",
            {},
            list.map(({ path, verdict }) => {
              const anchor = el("a", { href: `#${job.issue}/${path}` }, nameOf(path));
              if (path === open.path) anchor.setAttribute("aria-current", "page");
              return el("li", {}, anchor, verdict ? chip(verdict) : null);
            }),
          ),
        ]),
      ),
      el(
        "div",
        { className: "file" },
        open.path === "design"
          ? design
            ? designView(design, job)
            : el("p", {}, "The design cannot be read.")
          : open.path === "brief"
          ? briefView(text)
          : !open.path.endsWith(".md")
            ? // biome-ignore lint/suspicious/noControlCharactersInRegex: a log's colour codes
              el("pre", { tabIndex: 0 }, text.replace(/\u001b\[[0-9;]*m/g, ""))
            : markdown(text),
      ),
    ),
  ];
}

// ---- Refresh -----------------------------------------------------------------------------------

let shown = "";
let turns = 0;

async function render() {
  turns += 1;
  const turn = turns;
  const [jobs, texts, requirements, factory, lessons] = await Promise.all(
    ["/api/jobs", "/api/texts", "/api/requirements", "/api/factory", "/api/lessons"].map(async (path) =>
      (await fetch(path)).json(),
    ),
  );
  const asking = jobs.filter((job) => ASKING.includes(job.stage)).length;
  const running = jobs.filter(isRunning).length;
  const toReview = jobs.filter((job) => job.stage === "handed-over").length;
  const toTest = jobs.filter((job) => job.stage === "merged" && job.served).length;
  const unsettled = texts.filter(asks).length;
  const [, issue, path] = /^#(\d+)(?:\/(.+))?$/.exec(decodeURI(location.hash)) ?? [];
  const job = jobs.find((one) => one.issue === Number(issue));
  const onTexts = location.hash === "#texts";
  const onNumbers = location.hash === "#numbers";
  const onLessons = location.hash === "#lessons";
  const [, onRequirements, item] =
    /^#(requirements)(?:\/(.+))?$/.exec(decodeURI(location.hash)) ?? [];
  look = currentLook(factory.dashboard);
  const scene = await applyLook(look);
  const onBoard = !job && !onTexts && !onRequirements && !onNumbers && !onLessons;
  const floor = onBoard ? scene : null;
  const nodes = job
    ? await jobPage(job, path)
    : onNumbers
      ? numbersPage(await (await fetch("/api/numbers")).json())
      : onLessons
      ? lessonsPage(lessons, redraw)
      : onTexts
      ? textsPage(texts)
      : onRequirements
        ? requirementsPage(requirements, item)
        : floor
          ? tray(jobs, texts, requirements, floor, lessons)
          : board(jobs, texts, requirements, factory, lessons);

  // A slower answer for a page already left is dropped.
  if (turn !== turns) return;
  notifyChanges(jobs);
  markTab(factory.name, jobs);

  // The floor keeps its own elements from one answer to the next, so what moves on it glides.
  sceneHost.hidden = !floor;
  if (floor) floor.update(sceneHost, { jobs, now: Date.now(), look });

  const next = el("main", {}, nodes);
  // Times move and files grow, but a page that says the same keeps its selection and its focus.
  if (next.innerHTML === shown) return;
  const active = document.activeElement;
  const href = active?.getAttribute("href");
  const focused = active?.id ? `#${active.id}` : href && `a[href="${CSS.escape(href)}"]`;
  const caret = active?.tagName === "TEXTAREA" && [active.selectionStart, active.selectionEnd];
  shown = next.innerHTML;
  document.body.classList.toggle("wide", !job && !onTexts && !item && !onNumbers && !onLessons);
  view.replaceChildren(...next.childNodes);
  const again = focused && view.querySelector(focused);
  again?.focus({ preventScroll: true });
  if (caret) again?.setSelectionRange(...caret);
  count.textContent = `${asking} to answer, ${running} running, ${toReview} to review${toTest > 0 ? `, ${toTest} to test` : ""}${unsettled > 0 ? `, ${unsettled} issue texts need a person` : ""}`;
  title.textContent = factory.name;
}

async function refresh() {
  try {
    await render();
    document.body.classList.remove("offline");
  } catch {
    document.body.classList.add("offline");
    count.textContent = "The dashboard has stopped. What you see is its last answer.";
    shown = "";
  }
}

bindLook(redraw);
bindNotifications(document.querySelector("#notify-choice"));
bindTexts(redraw);
bindRequirements(redraw);
addEventListener("hashchange", () => {
  scrollTo(0, 0);
  refresh();
});
setInterval(refresh, POLL_MS);
refresh();
