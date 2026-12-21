// The numbers of the line, at #numbers: what it delivered week by week, where the tokens and the time
// go, and where it struggles. And on a job's page, what each of its stages took.
import { el } from "./dom.js";
import { thousands } from "./line.js";

const DAY = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const weekName = (start) => DAY.format(new Date(`${start}T00:00:00Z`));
const percent = (part, whole) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function minutes(count) {
  if (count === null || count === undefined) return "–";
  if (count < 60) return `${count} min`;
  return `${Math.floor(count / 60)} h ${count % 60} min`;
}

// ---- The tooltip -------------------------------------------------------------------------------

let tip = null;

/** One tooltip for every bar, just above it: the value first, then what it is. */
function showTip(target, value, label) {
  tip ??= document.body.appendChild(el("div", { className: "chart-tip", role: "tooltip" }));
  tip.replaceChildren(el("strong", {}, value), el("span", {}, label));
  tip.hidden = false;
  const box = (target.querySelector(".bar") ?? target).getBoundingClientRect();
  tip.style.setProperty("--x", `${box.left + box.width / 2 + scrollX}px`);
  tip.style.setProperty("--y", `${box.top + scrollY}px`);
}
const hideTip = () => {
  if (tip) tip.hidden = true;
};

/** A mark that shows its value on hover and on focus. */
function hoverable(node, value, label) {
  node.tabIndex = 0;
  node.setAttribute("aria-label", `${label}: ${value}`);
  for (const kind of ["pointerenter", "focus"]) node.addEventListener(kind, () => showTip(node, value, label));
  for (const kind of ["pointerleave", "blur"]) node.addEventListener(kind, hideTip);
  return node;
}

// ---- Marks -------------------------------------------------------------------------------------

/**
 * Columns over the weeks, one hue, on one baseline. The highest and the latest carry their value;
 * the others show it on hover, and in the table.
 */
function columns(title, weeks, value, format) {
  const values = weeks.map(value);
  const top = Math.max(...values, 1);
  const highest = values.indexOf(Math.max(...values));
  return el(
    "figure",
    { className: "chart" },
    el("figcaption", {}, title),
    el(
      "div",
      { className: "columns" },
      weeks.map((week, index) => {
        const amount = values[index];
        const labelled = index === highest || index === weeks.length - 1;
        const column = el(
          "div",
          { className: "week" },
          el("div", { className: "bar" }),
          labelled ? el("span", { className: "value" }, format(amount)) : null,
          el("span", { className: "tick" }, index === weeks.length - 1 ? "This week" : weekName(week.start)),
        );
        column.style.setProperty("--size", `${(amount / top) * 100}%`);
        return hoverable(column, format(amount), `week of ${weekName(week.start)}`);
      }),
    ),
  );
}

/** Horizontal bars, one per row, one hue, each with its value at its end. */
function bars(title, rows, format) {
  const top = Math.max(...rows.map((row) => row.value), 1);
  return el(
    "figure",
    { className: "chart" },
    el("figcaption", {}, title),
    el(
      "ol",
      { className: "bars" },
      rows.map(({ name, value }) => {
        const bar = el("div", { className: "bar" });
        bar.style.setProperty("--size", `${(value / top) * 100}%`);
        return hoverable(
          el("li", {}, el("span", { className: "name" }, name), el("div", { className: "track" }, bar), el("span", { className: "value" }, format(value))),
          format(value),
          name,
        );
      }),
    ),
  );
}

/** Ratios, one per row, each against its own whole: a name, a meter and the figure. */
function meters(rows) {
  return el(
    "ul",
    { className: "meters" },
    rows.map(({ name, part, whole, of }) => {
      const bar = el("div", { className: "bar" });
      bar.style.setProperty("--size", `${percent(part, whole)}%`);
      const figure = `${part} of ${whole} ${of} (${percent(part, whole)}%)`;
      return hoverable(
        el("li", {}, el("span", { className: "name" }, name), el("div", { className: "track" }, bar), el("span", { className: "value" }, figure)),
        `${percent(part, whole)}%`,
        `${name}: ${part} of ${whole} ${of}`,
      );
    }),
  );
}

const tile = (label, value) => el("div", { className: "tile" }, el("dt", {}, label), el("dd", {}, value));

// ---- The page ----------------------------------------------------------------------------------

export function numbersPage(data) {
  const { overall, weeks, stages, struggles } = data;
  const table = el(
    "details",
    { className: "table-view" },
    el("summary", {}, "The weeks as a table"),
    el(
      "div",
      { className: "scroll", tabIndex: 0 },
      el(
        "table",
        {},
        el(
          "thead",
          {},
          el(
            "tr",
            {},
            ["Week of", "Started", "Pull requests", "Delivered", "Tokens written", "Median time to a pull request"].map(
              (name) => el("th", {}, name),
            ),
          ),
        ),
        el(
          "tbody",
          {},
          weeks.map((week) =>
            el(
              "tr",
              {},
              [
                weekName(week.start),
                week.started,
                week.pullRequests,
                week.delivered,
                thousands(week.tokens),
                minutes(week.minutesToPullRequest),
              ].map((cell) => el("td", {}, String(cell))),
            ),
          ),
        ),
      ),
    ),
  );
  const reviews = struggles.reviews
    .filter(({ total }) => total > 0)
    .toSorted((a, b) => b.changes / b.total - a.changes / a.total)
    .map(({ lens, changes, total }) => ({ name: `The ${lens} review sent it back`, part: changes, whole: total, of: "reviews" }));
  return [
    el("p", { className: "back" }, el("a", { href: "#board" }, "All jobs")),
    el(
      "section",
      { className: "numbers" },
      el("h2", {}, "How the line goes"),
      el(
        "p",
        { className: "meta" },
        `The last ${weeks.length} weeks, from the ${struggles.jobs} jobs that started in them. Time is working time: waits for you or for the test environment are left out.`,
        data.demo ? " These numbers are made up: this is the demo." : "",
      ),
      el(
        "dl",
        { className: "tiles" },
        tile("Pull requests opened", String(overall.pullRequests)),
        tile("Median time to a pull request", minutes(overall.minutesToPullRequest)),
        tile("Tokens written per job", overall.tokensPerJob === null ? "–" : thousands(overall.tokensPerJob)),
        tile("Rounds per job", struggles.rounds === null ? "–" : struggles.rounds.toFixed(1)),
      ),
      el(
        "div",
        { className: "charts" },
        columns("Pull requests opened, by week", weeks, (week) => week.pullRequests, String),
        columns("Tokens written, by the week each job started", weeks, (week) => week.tokens, thousands),
      ),
      table,
      el(
        "div",
        { className: "charts" },
        bars(
          "Where the tokens go, by stage",
          stages.filter(({ tokens }) => tokens > 0).toSorted((a, b) => b.tokens - a.tokens).map(({ stage, tokens }) => ({ name: stage, value: tokens })),
          thousands,
        ),
        bars(
          "Working time a job spends at each stage, median",
          stages.filter(({ minutes: spent }) => spent).map(({ stage, minutes: spent }) => ({ name: stage, value: spent })),
          minutes,
        ),
      ),
      el("h3", {}, "Where it struggles"),
      el(
        "p",
        { className: "meta" },
        "Each share against its own whole. A review that sends work back often is where a better rule, plan or prompt pays most.",
      ),
      meters([
        { name: "Needed you", part: struggles.neededYou, whole: struggles.jobs, of: "jobs" },
        { name: "The gate failed", part: struggles.gate.failed, whole: struggles.gate.runs, of: "runs" },
        ...reviews,
      ]),
    ),
  ];
}

export const numbersLink = () =>
  el(
    "section",
    {},
    el("h2", {}, "Numbers"),
    el(
      "p",
      {},
      "Pull requests and tokens by week, where the time goes, and where the line struggles. ",
      el("a", { href: "#numbers" }, "See the numbers"),
    ),
  );

/** On a job's page: what each stage took, in time and in tokens. */
export function stageList(job) {
  const rows = job.stages ?? [];
  if (rows.length === 0) return null;
  const top = Math.max(...rows.map((row) => row.tokens), 1);
  return el(
    "details",
    { className: "stage-numbers" },
    el("summary", {}, "Time and tokens by stage"),
    el(
      "ul",
      { className: "meters" },
      rows.map(({ stage, minutes: spent, tokens }) => {
        const bar = el("div", { className: "bar" });
        bar.style.setProperty("--size", `${(tokens / top) * 100}%`);
        const figure = `${minutes(spent)}${tokens > 0 ? ` · ${thousands(tokens)} tokens` : ""}`;
        return hoverable(
          el("li", {}, el("span", { className: "name" }, stage), el("div", { className: "track" }, bar), el("span", { className: "value" }, figure)),
          figure,
          stage,
        );
      }),
    ),
  );
}
