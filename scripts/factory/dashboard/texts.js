// The record of the sync, at #texts: what waits for a person, then each description it corrected, the
// old text beside the new one.
import { folded, rows } from "./diff.js";
import { chip, el, link, markdown } from "./dom.js";

const ASKS = {
  BUILT: "It looks built already. Close it on GitHub if you agree.",
  UNWANTED: "It looks no longer wanted. Close it on GitHub if you agree.",
  UNDECIDED:
    "Nobody has decided what to build. Once the answer is recorded, the next sync corrects the text.",
};
const DAY = new Intl.DateTimeFormat("en-GB", {
  ...{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
});

// The page's own state, kept while it redraws.
const whole = new Set();
const unfolded = new Set();
let redraw = () => {};
export const bindTexts = (again) => {
  redraw = again;
};

/** Whether a text waits for a person. */
export const asks = (text) => text.state === "asks" || text.state === "failed";

const side = (parts) =>
  el(
    "div",
    {},
    (parts ?? []).map(({ text, changed }) => (changed ? el("mark", {}, text) : text)),
  );

function comparison(text) {
  const list = rows(text.old.trim(), text.body.trim());
  const all = whole.has(text.issue);
  const shown = all ? list : folded(list);
  const toggle = el(
    "button",
    { type: "button", className: "quiet", id: `whole-${text.issue}` },
    all ? "Show only what changed" : "Show the whole text",
  );
  toggle.addEventListener("click", () => {
    if (all) whole.delete(text.issue);
    else whole.add(text.issue);
    redraw();
  });
  return el(
    "div",
    { className: "comparison" },
    el(
      "div",
      {
        className: "diff",
        tabIndex: 0,
        role: "group",
        ariaLabel: `Old and new text of #${text.issue}`,
      },
      el("div", { className: "head" }, "Before"),
      el("div", { className: "head" }, "After"),
      shown.flatMap((row) => {
        if (row.hidden)
          return el("p", {}, row.hidden === 1 ? "1 line stays" : `${row.hidden} lines stay`);
        if ("same" in row) return [side([{ text: row.same }]), side([{ text: row.same }])];
        const [before, after] = [side(row.before), side(row.after)];
        if (row.before) before.classList.add("gone");
        if (row.after) after.classList.add("came");
        return [before, after];
      }),
    ),
    toggle,
  );
}

/** What is behind a line, out of the way until somebody wants it. */
function fold(text, name, ...children) {
  const key = `${text.issue} ${name}`;
  const node = el("details", {}, el("summary", {}, name), children);
  if (unfolded.has(key)) node.setAttribute("open", "");
  node.addEventListener("toggle", () => (node.open ? unfolded.add(key) : unfolded.delete(key)));
  return node;
}

function row(text) {
  const [summary, ...rest] = (text.why ?? "").split("\n\n");
  const reasons = rest.join("\n\n");
  return el(
    "article",
    { className: "text" },
    el(
      "div",
      { className: "title" },
      el("h3", {}, link(text.url, `#${text.issue} ${text.title}`)),
      text.verdict && text.state === "asks" ? chip(text.verdict) : null,
    ),
    el(
      "p",
      { className: "meta" },
      text.state === "failed"
        ? `No usable answer: ${text.trouble}. /factory sync ${text.issue} tries again.`
        : (ASKS[text.verdict] ?? `${DAY.format(new Date(text.at))}: ${text.outcome}`),
    ),
    summary ? markdown(summary) : null,
    text.question && text.state === "asks"
      ? el("div", { className: "question" }, markdown(text.question))
      : null,
    text.body ? fold(text, "What changed", comparison(text)) : null,
    reasons ? fold(text, "Why", markdown(reasons)) : null,
  );
}

const group = (name, texts) =>
  texts.length > 0
    ? el("section", {}, el("h2", {}, `${name} (${texts.length})`), texts.map(row))
    : "";

export function textsPage(texts) {
  const drafting = texts.filter((text) => text.state === "drafting").length;
  const done = texts
    .filter((text) => text.state === "done")
    .sort((a, b) => b.at.localeCompare(a.at));
  return [
    el("p", { className: "back" }, el("a", { href: "#board" }, "All jobs")),
    el(
      "section",
      {},
      el("h2", {}, "Issue descriptions"),
      el(
        "p",
        { className: "meta" },
        "The factory corrects them by itself. GitHub keeps every earlier text under “edited”. ",
        drafting > 0 ? `${drafting} still with an agent.` : "",
      ),
    ),
    group("Need a person", texts.filter(asks)),
    group(
      "Corrected",
      done.filter((text) => text.body),
    ),
    group(
      "Still right",
      done.filter((text) => !text.body),
    ),
  ];
}

/** The board's way in. */
export function textsLink(texts) {
  if (texts.length === 0) return null;
  const [drafting, waiting, corrected] = [
    texts.filter((text) => text.state === "drafting").length,
    texts.filter(asks).length,
    texts.filter((text) => text.state === "done" && text.body).length,
  ];
  return el(
    "section",
    {},
    el("h2", {}, "Issue descriptions"),
    el(
      "p",
      {},
      `${corrected} corrected, ${waiting} need a person, ${drafting} with an agent. `,
      el("a", { href: "#texts" }, "See them"),
    ),
  );
}
