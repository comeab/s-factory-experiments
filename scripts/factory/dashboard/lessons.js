// The lessons for the factory, at #lessons: what the analyst proposed after each delivered job, for the
// developer to accept, join to one logged already, or reject with a reason; and the log, with what
// is still to make. The server writes the decision to the lessons file, for the developer to commit.
import { el, markdown } from "./dom.js";

const reasons = new Map(); // why not, as typed, by lesson
const notices = new Map(); // what the server said of the last decision, by lesson

async function decide(again, which, decision, why = null) {
  try {
    const response = await fetch("/api/lessons", {
      method: "POST",
      body: JSON.stringify({ which, decision, why }),
    });
    const said = await response.text();
    notices.set(which, { ok: response.ok, said });
    if (response.ok) reasons.delete(which);
  } catch {
    notices.set(which, { ok: false, said: "Not saved: the dashboard does not answer." });
  }
  return again();
}

const notice = (which) => {
  const { ok, said } = notices.get(which) ?? {};
  return said ? el("p", { role: ok ? "status" : "alert", className: ok ? "meta" : "" }, said) : null;
};

/** The jobs that showed a lesson, as links to their pages. */
const sources = (from) =>
  from.flatMap((key, index) => {
    const [, issue] = /^#(\d+)/.exec(key) ?? [];
    return [index ? ", " : "", issue ? el("a", { href: `#${issue}` }, key) : key];
  });

/** A reason, and the button that rejects with it. */
function rejecting(again, which) {
  const id = `why-${which.replace(/\W/g, "-")}`;
  const field = el("input", { type: "text", id, value: reasons.get(which) ?? "", placeholder: "why not, so it is not proposed again" });
  field.setAttribute("aria-label", `Why ${which} is rejected`);
  field.addEventListener("input", () => reasons.set(which, field.value));
  const button = el("button", { type: "button", className: "quiet danger" }, "Reject");
  button.addEventListener("click", () => decide(again, which, "reject", reasons.get(which) ?? ""));
  return el("div", { className: "reject" }, field, button);
}

function pendingCard(again, { issue, title, lesson }, logged) {
  const which = `${issue}.${lesson.n}`;
  const accept = el("button", { type: "button" }, "Accept");
  accept.addEventListener("click", () => decide(again, which, "accept"));
  const repeated = lesson.same && logged.find((entry) => entry.id === lesson.same);
  const same = repeated ? el("button", { type: "button", className: "quiet" }, `Same as ${lesson.same}`) : null;
  same?.addEventListener("click", () => decide(again, which, "same"));
  return el(
    "li",
    { className: "lesson" },
    el("p", { className: "meta" }, el("a", { href: `#${issue}` }, `#${issue}`), ` ${title}, lesson ${lesson.n}`),
    el("div", { className: "body" }, markdown(lesson.text)),
    repeated
      ? el("p", { className: "meta" }, `The analyst says it repeats ${repeated.id}, ${repeated.status}: ${repeated.title}.`)
      : null,
    el("div", { className: "controls" }, accept, same, rejecting(again, which)),
    notice(which),
  );
}

function entryCard(again, entry, demo) {
  const applied = el("button", { type: "button" }, "Mark it made");
  applied.addEventListener("click", () => decide(again, entry.id, "applied"));
  return el(
    "li",
    { className: `lesson ${entry.status}` },
    el("p", { className: "meta" }, el("strong", {}, entry.id), ` from `, sources(entry.from)),
    el("h4", {}, entry.title),
    entry.why ? el("p", {}, el("em", {}, "Why not: "), entry.why) : null,
    entry.body ? el("details", {}, el("summary", {}, "What happened"), markdown(entry.body)) : null,
    entry.status === "accepted" && !demo ? el("div", { className: "controls" }, applied, rejecting(again, entry.id)) : null,
    notice(entry.id),
  );
}

/** On the board: how many lessons wait, and the way to them. Nothing when the project keeps no log. */
export function lessonsLink(data) {
  if (!data?.path) return null;
  const toMake = data.entries.filter((entry) => entry.status === "accepted").length;
  const waiting = data.pending.length;
  return el(
    "section",
    {},
    el("h2", {}, "Lessons for the factory"),
    el(
      "p",
      {},
      waiting > 0 ? `${waiting} from the analyst wait for your decision` : "None waits for your decision",
      toMake > 0 ? `, and ${toMake} accepted ${toMake === 1 ? "is" : "are"} still to make. ` : ". ",
      el("a", { href: "#lessons" }, "See the lessons"),
    ),
  );
}

export function lessonsPage(data, again) {
  if (!data.path) {
    return [
      el("h2", {}, "Lessons for the factory"),
      el("p", {}, "The project keeps no lessons log: set knowledge.lessons in factory.config.mjs."),
    ];
  }
  const by = (status) => data.entries.filter((entry) => entry.status === status);
  const group = (title, entries, open) =>
    entries.length > 0
      ? el(
          "details",
          { className: "lesson-group", open },
          el("summary", {}, `${title} (${entries.length})`),
          el("ol", { className: "lessons" }, entries.map((entry) => entryCard(again, entry, data.demo))),
        )
      : null;
  return [
    el("p", {}, el("a", { href: "#" }, "All jobs")),
    el("h2", {}, "Lessons for the factory"),
    el(
      "p",
      { className: "meta" },
      "What the analyst learned from each delivered job. Accept a lesson to make it a change of the factory, or reject it with a reason so it is not proposed again. Your decisions go to ",
      el("code", {}, data.path),
      data.demo ? ": this is the demo, so nothing is kept." : ": commit it, so the analyst and the team read them.",
    ),
    el("h3", { className: "lessons-heading" }, `Waiting for you (${data.pending.length})`),
    data.pending.length > 0
      ? el("ol", { className: "lessons" }, data.pending.map((one) => pendingCard(again, one, data.entries)))
      : el("p", { className: "none" }, "Nothing: every lesson the analysts proposed is decided."),
    group("Accepted, still to make", by("accepted"), true),
    group("Made", by("applied"), false),
    group("Rejected", by("rejected"), false),
  ];
}
