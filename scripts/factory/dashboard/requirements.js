// The requirements, at #requirements: every item of the registry in the groups of the config, by
// the state of its parts or by whether its spec is proven; and one item, at #requirements/<id>, its
// requirements against the layers their tests live in.
import { el } from "./dom.js";

const STATES = ["ready", "provisional", "blocked"];
const DAY = new Intl.DateTimeFormat("en-GB", {
  ...{ day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
});
const TONE = {
  proven: "good",
  "not proven": "wait",
  failed: "bad",
  passed: "good",
  skipped: "wait",
};

// The page's own state, kept while it redraws.
let lens = "ready";
let redraw = () => {};
export const bindRequirements = (again) => {
  redraw = again;
};

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const countsOf = (values) => {
  const counts = new Map();
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
  return counts;
};
const proven = (item) => item.requirements.filter((one) => one.status === "proven").length;

/** The sentence under a tile's squares. */
function partsLine(item) {
  const counts = countsOf(item.parts.map((part) => part.state));
  return [...STATES, ...[...counts.keys()].filter((state) => !STATES.includes(state))]
    .filter((state) => counts.has(state))
    .map((state) => `${counts.get(state)} ${state}`)
    .join(" · ");
}

function proofLine(item) {
  if (item.requirements.length === 0) return "Not described yet";
  const known = item.requirements.some((one) => one.status);
  return `${plural(item.requirements.length, "requirement")}${known ? ` · ${proven(item)} proven` : " · not proved yet"}`;
}

const square = (tone, title) => el("span", { className: `square ${tone}`, title });

function squares(item) {
  if (lens === "asked") {
    const all = asked(item);
    if (all.length === 0) return [square("unconverted", "No desires converted yet")];
    return all.map((one) => square(toneOf(one), `${one.id} ${one.name}`));
  }
  if (lens === "ready")
    return item.parts.map((part) => square(part.state, `${part.name}: ${part.state}`));
  if (item.requirements.length === 0) return [square("undescribed", "Not described yet")];
  return item.requirements.map((one) =>
    square(TONE[one.status] ?? "unknown", `${one.name}: ${one.status ?? "not proved yet"}`),
  );
}

function tile(item) {
  const decisions = new Set(item.parts.flatMap((part) => part.decisions)).size;
  const meta = [
    item.scope === "now" ? null : item.scope,
    item.checkpoint,
    decisions === 0 ? "no decision" : plural(decisions, "decision"),
  ].filter(Boolean);
  const note = { ready: partsLine, proven: proofLine, asked: askedLine }[lens](item);
  return el(
    "li",
    { className: `tile${item.scope === "now" ? "" : " later"}` },
    el("h4", {}, el("a", { href: `#requirements/${item.id}` }, item.title)),
    el("p", { className: "meta" }, meta.join(" · ")),
    el("div", { className: "squares", role: "img", ariaLabel: note }, squares(item)),
    el("p", { className: "note" }, note),
  );
}

function group(one, items) {
  const mine = one.items.map((id) => items.get(id));
  const parts = mine.reduce((sum, item) => sum + item.parts.length, 0);
  const described = mine.filter((item) => item.requirements.length > 0).length;
  const converted = mine.filter((item) => asked(item).length > 0).length;
  const count = {
    ready: `${plural(mine.length, "item")} · ${plural(parts, "part")}`,
    proven: `${described} of ${plural(mine.length, "item")} described`,
    asked: `${converted} of ${plural(mine.length, "item")} with desires converted`,
  }[lens];
  return el(
    one.kind === "stage" ? "li" : "section",
    { className: one.kind },
    el(
      "div",
      { className: "group-head" },
      el(one.kind === "stage" ? "h3" : "h2", {}, one.name),
      el("p", { className: "meta" }, `${one.about} · ${count}`),
    ),
    el("ul", { className: "tiles" }, mine.map(tile)),
  );
}

function stat(label, figure, unit, line) {
  return el(
    "div",
    { className: "stat" },
    el("p", { className: "label" }, label),
    el("p", { className: "figure" }, String(figure), el("span", {}, ` ${unit}`)),
    el("p", { className: "meta" }, line),
  );
}

function lensButton(key, label) {
  const button = el("button", { type: "button", id: `lens-${key}` }, label);
  button.setAttribute("aria-pressed", String(lens === key));
  button.addEventListener("click", () => {
    lens = key;
    redraw();
  });
  return button;
}

const LEGENDS = {
  ready: [
    ["ready", "Part ready"],
    ["provisional", "Provisional, on an assumption"],
    ["blocked", "Blocked by a decision"],
  ],
  asked: [
    ["good", "Asked and proven"],
    ["wait", "Asked and built, not proven"],
    ["undescribed", "Asked, not built yet"],
    ["unconverted", "No desires converted yet"],
  ],
  proven: [
    ["good", "Requirement proven: its tests ran and passed"],
    ["wait", "Not proven: a test skipped or did not run"],
    ["bad", "A test failed"],
    ["undescribed", "Item not described yet"],
  ],
};

function mapPage(data) {
  const items = new Map(data.items.map((item) => [item.id, item]));
  const parts = data.items.flatMap((item) => item.parts);
  const states = countsOf(parts.map((part) => part.state));
  const all = data.items.flatMap((item) => item.requirements);
  const described = data.items.filter((item) => item.requirements.length > 0).length;
  const cited = new Set(data.items.flatMap((item) => item.sources)).size;
  const sections = data.documents.reduce((sum, one) => sum + one.sections, 0);
  const chapters = data.documents.reduce((sum, one) => sum + one.chapters, 0);
  const proof = data.proof
    ? `${all.filter((one) => one.status === "proven").length} of ${all.length}`
    : "—";
  const stages = data.groups.filter((one) => one.kind === "stage");
  const bands = data.groups.filter((one) => one.kind !== "stage");
  return [
    el(
      "div",
      { className: "stats" },
      stat(
        "Asked for · documents",
        sections,
        "sections",
        `${chapters} chapters in ${plural(data.documents.length, "document")}`,
      ),
      stat(
        "Scoped · registry",
        data.items.length,
        `items, ${parts.length} parts`,
        `${STATES.map((state) => `${states.get(state) ?? 0} ${state}`).join(" · ")} · ${cited} sections cited`,
      ),
      stat(
        "Described · docs/specs",
        described,
        `of ${data.items.length} items`,
        plural(all.length, "requirement"),
      ),
      stat(
        "Proven",
        proof,
        "requirements",
        data.proof
          ? `at ${data.commit}, ${DAY.format(new Date(data.proof.at))}${data.proof.services ? "" : ", without its services"}`
          : "Not proved yet: node scripts/factory/proof.mjs",
      ),
    ),
    el(
      "div",
      { className: "lens" },
      el(
        "div",
        { role: "group", ariaLabel: "Colour the map by", className: "toggle" },
        lensButton("ready", "Readiness"),
        lensButton("proven", "Described and proven"),
        lensButton("asked", "Asked, built, proven"),
      ),
      el(
        "ul",
        { className: "legend", ariaLabel: "Legend" },
        LEGENDS[lens].map(([tone, words]) => el("li", {}, square(tone, ""), words)),
      ),
    ),
    el(
      "section",
      {},
      el("h2", {}, "The product, stage by stage"),
      el(
        "ol",
        { className: "stages" },
        stages.map((one) => group(one, items)),
      ),
    ),
    ...bands.map((one) => group(one, items)),
    lens === "asked" ? sourcesList(data.sources) : null,
  ];
}

// ---- What was asked ---------------------------------------------------------------------------

/** What became of a requirement asked for: proven, built and not proven, or not built. */
const toneOf = (one) => {
  if (one.built.length === 0) return "undescribed";
  return one.built.every((built) => built.status === "proven") ? "good" : "wait";
};
const asked = (item) => item.desired.filter((one) => !one.withdrawn);

function askedLine(item) {
  const all = asked(item);
  if (all.length === 0) return "No desires converted yet";
  const built = all.filter((one) => one.built.length > 0).length;
  const proved = all.filter((one) => toneOf(one) === "good").length;
  return `${all.length} asked · ${built} built · ${proved} proven`;
}

function sourcesList(sources) {
  const converted = sources.filter((one) => one.converted);
  const waiting = sources.filter((one) => !one.converted);
  const row = (one) =>
    el(
      "li",
      {},
      el("span", {}, el("code", {}, one.id), ` ${one.name}`),
      el(
        "span",
        { className: one.converted ? "cited" : "meta" },
        `${plural(one.paragraphs, "paragraph")}${one.converted ? " · converted" : ""}`,
      ),
    );
  return el(
    "section",
    {},
    el("h2", {}, "Sources of desires"),
    el(
      "p",
      { className: "meta" },
      `${converted.length} of ${plural(sources.length, "source")} converted. Convert one with /factory formalize <source>.`,
    ),
    el("ul", { className: "rows" }, [...converted, ...waiting].map(row)),
  );
}

// ---- One item ----------------------------------------------------------------------------------

function cell(proofs) {
  if (proofs.length === 0) return el("td", { className: "none" }, "—");
  const results = countsOf(proofs.map((one) => one.result ?? "not proved"));
  return el(
    "td",
    {},
    [...results].map(([result, count]) =>
      el("span", { className: `chip ${TONE[result] ?? ""}` }, `${count} ${result}`),
    ),
  );
}

function requirementsTable(item, layers) {
  const used = layers.filter(([key]) =>
    item.requirements.some((one) => one.proofs.some((proof) => proof.layer === key)),
  );
  const shown = used.length > 0 ? used : layers;
  return el(
    "div",
    { className: "scroll", role: "region", ariaLabel: "Requirements against layers", tabIndex: 0 },
    el(
      "table",
      { className: "matrix" },
      el(
        "thead",
        {},
        el(
          "tr",
          {},
          el("th", { scope: "col" }, "Requirement"),
          el("th", { scope: "col" }, "Source"),
          shown.map(([, label]) => el("th", { scope: "col" }, label)),
          el("th", { scope: "col" }, "Status"),
        ),
      ),
      el(
        "tbody",
        {},
        item.requirements.map((one) =>
          el(
            "tr",
            {},
            el(
              "th",
              { scope: "row" },
              one.name,
              el("p", { className: "meta" }, plural(one.scenarios, "scenario")),
            ),
            el(
              "td",
              {},
              one.sources.map((source) => el("p", {}, source)),
              one.instead
                ? el("p", { className: "instead" }, `Differs from the source: ${one.instead}`)
                : null,
            ),
            shown.map(([key]) => cell(one.proofs.filter((proof) => proof.layer === key))),
            el(
              "td",
              {},
              el(
                "span",
                { className: `chip ${TONE[one.status] ?? ""}` },
                one.status ?? "not proved yet",
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

function itemPage(data, item) {
  const decisions = new Set(item.parts.flatMap((part) => part.decisions)).size;
  const cites = (section) =>
    item.requirements.filter((one) => one.sources.includes(section)).length;
  const sections = item.sources.filter((section) => cites(section) > 0).length;
  const group = data.groups.find((one) => one.items.includes(item.id));
  return [
    el(
      "nav",
      { className: "crumbs", ariaLabel: "Where this is" },
      el("a", { href: "#requirements" }, "All requirements"),
      ` › ${group?.name ?? ""}`,
    ),
    el(
      "section",
      {},
      el("h2", { className: "title" }, item.title),
      el(
        "p",
        { className: "meta" },
        el("code", {}, item.id),
        ` · ${item.module} · ${item.scope}${item.checkpoint ? ` · ${item.checkpoint}` : ""}${item.issue ? ` · tracking issue #${item.issue}` : ""}`,
      ),
      el(
        "div",
        { className: "stats" },
        stat("Parts", item.parts.length, "", partsLine(item)),
        stat("Decisions", decisions, "", "behind its parts"),
        stat("Sections cited", `${sections} of ${item.sources.length}`, "", "with a requirement"),
        stat("Requirements", item.requirements.length, "", proofLine(item)),
      ),
    ),
    el(
      "section",
      {},
      el("h2", {}, "Requirements against layers"),
      item.requirements.length === 0
        ? el(
            "p",
            { className: "none" },
            "Not described yet. The pull request that next changes this item's behaviour writes its spec, docs/specs/",
            el("code", {}, `${item.id}.md`),
            ".",
          )
        : [
            el(
              "p",
              { className: "meta" },
              `A cell counts the cited tests in that layer, by their result in the proof of ${data.commit}.`,
            ),
            requirementsTable(item, data.layers),
          ],
    ),
    el(
      "section",
      {},
      el("h2", {}, "What was asked"),
      item.desired.length === 0
        ? el(
            "p",
            { className: "none" },
            "No desires converted for this item yet: /factory formalize <source>, with the chapters it cites.",
          )
        : [
            el(
              "p",
              { className: "meta" },
              `${askedLine(item)}. Built: a requirement of the spec cites it.`,
            ),
            el(
              "ul",
              { className: "rows asked" },
              item.desired.map((one) =>
                el(
                  "li",
                  { className: one.withdrawn ? "withdrawn" : "" },
                  square(one.withdrawn ? "undescribed" : toneOf(one), ""),
                  el(
                    "span",
                    {},
                    el("code", {}, one.id),
                    ` ${one.name}`,
                    one.amended > 0
                      ? el("span", { className: "meta" }, ` · amended ${one.amended}×`)
                      : null,
                    one.withdrawn ? el("span", { className: "meta" }, " · withdrawn") : null,
                  ),
                  el(
                    "span",
                    { className: "meta" },
                    one.built.length === 0
                      ? "not built"
                      : one.built
                          .map((built) => `${built.name}: ${built.status ?? "not proved yet"}`)
                          .join("; "),
                  ),
                ),
              ),
            ),
          ],
    ),
    el(
      "div",
      { className: "halves" },
      el(
        "section",
        {},
        el("h2", {}, "What the documents ask, section by section"),
        el(
          "p",
          { className: "meta" },
          "A section with no requirement is not described yet, which is not the same as not built.",
        ),
        el(
          "ul",
          { className: "rows" },
          item.sources.map((section) => {
            const count = cites(section);
            return el(
              "li",
              {},
              el("span", {}, section),
              el(
                "span",
                { className: count > 0 ? "cited" : "meta" },
                count > 0 ? plural(count, "requirement") : "Not described",
              ),
            );
          }),
        ),
      ),
      el(
        "section",
        {},
        el("h2", {}, "Parts in the registry"),
        el(
          "ul",
          { className: "parts" },
          item.parts.map((part) =>
            el(
              "li",
              {},
              square(part.state, part.state),
              el(
                "span",
                {},
                part.name,
                el(
                  "span",
                  { className: "meta" },
                  ` · ${part.state}${part.decisions.length > 0 ? ` · ${part.decisions.map((one) => `#${one}`).join(", ")}` : ""}`,
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  ];
}

/** #requirements, or one item's page. */
export function requirementsPage(data, id) {
  const item = id && data.items.find((one) => one.id === id);
  if (item) return itemPage(data, item);
  if (id) return [el("p", { className: "empty" }, `The registry has no item ${id}.`)];
  return mapPage(data);
}

/** The line on the board that leads to the page. */
export function requirementsLink(data) {
  const all = data.items.flatMap((item) => item.requirements);
  const described = data.items.filter((item) => item.requirements.length > 0).length;
  const known = data.proof
    ? `, ${all.filter((one) => one.status === "proven").length} of them proven at ${data.commit}`
    : "";
  return el(
    "section",
    {},
    el("h2", {}, "Requirements"),
    el(
      "p",
      {},
      `${described} of ${data.items.length} items have a spec, with ${plural(all.length, "requirement")}${known}. `,
      el("a", { href: "#requirements" }, "See them by stage"),
    ),
  );
}
