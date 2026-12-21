// The design of a change: the one the planner drew in plan.md, before anything is built, and the one
// its branch has, drawn from the diff. Both are the same model, so the dashboard draws them alike and
// the drift between them can be listed:
//
//   { direction, nodes: [{ id, label, kind, shape }], edges: [{ from, to, label, dashed }] }
//
// `kind` says what the change does to the part: new, changed, reused or removed. The planner writes a
// Mermaid flowchart, which GitHub draws too; this reads the part of Mermaid such a design needs. Without
// any input or output: state.mjs reads the branch.

export const KINDS = ["new", "changed", "reused", "removed"];
const DIRECTIONS = ["LR", "RL", "TD", "TB", "BT"];

// Each shape's brackets, the longest first, so that [( is not read as [.
const SHAPES = [
  [/^\[\((.*)\)\]$/s, "store"],
  [/^\(\((.*)\)\)$/s, "round"],
  [/^\[\[(.*)\]\]$/s, "box"],
  [/^\[\/(.*)\/\]$/s, "box"],
  [/^\[\\(.*)\\\]$/s, "box"],
  [/^\[(.*)\]$/s, "box"],
  [/^\((.*)\)$/s, "round"],
  [/^\{(.*)\}$/s, "choice"],
  [/^>(.*)\]$/s, "box"],
];
// The arrows of a flowchart, with an optional |label|.
const ARROW = /\s*(-->|==>|-\.->|---|-\.-|--o|--x|===)\s*(?:\|([^|]*)\|)?\s*/;

const unquote = (text) =>
  text
    .trim()
    .replace(/^"(.*)"$/s, "$1")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/`/g, "")
    .trim();

/** One node of a chain, as `id`, `id[label]` or `id(label):::kind`. */
function nodeIn(token) {
  const text = token.trim();
  const classed = /^(.*?):::([\w-]+)$/s.exec(text);
  const body = classed ? classed[1].trim() : text;
  const match = /^([\w.-]+)\s*(.*)$/s.exec(body);
  if (!match) return null;
  const [, id, rest] = match;
  let label = null;
  let shape = "box";
  if (rest) {
    const found = SHAPES.find(([pattern]) => pattern.test(rest));
    if (!found) return null;
    label = unquote(found[0].exec(rest)[1]);
    shape = found[1];
  }
  return { id, label, shape: rest ? shape : null, kind: classed?.[2] ?? null };
}

/** A Mermaid flowchart as the model above. What it cannot read, it leaves out. */
export function parseFlowchart(text) {
  const nodes = new Map();
  const edges = [];
  let direction = "LR";
  const note = (found) => {
    const known = nodes.get(found.id);
    const node = known ?? { id: found.id, label: found.id, kind: null, shape: "box" };
    if (found.label !== null) node.label = found.label;
    if (found.shape) node.shape = found.shape;
    if (found.kind && KINDS.includes(found.kind)) node.kind = found.kind;
    nodes.set(found.id, node);
    return node;
  };
  for (const raw of text.split(/\r?\n/)) {
    for (const statement of raw.split(";")) {
      const line = statement.replace(/%%.*$/, "").trim();
      if (!line) continue;
      const opening = /^(?:flowchart|graph)\b\s*(\w+)?/.exec(line);
      if (opening) {
        if (DIRECTIONS.includes(opening[1])) direction = opening[1] === "TB" ? "TD" : opening[1];
        continue;
      }
      if (/^(classDef|style|linkStyle|click|end|direction)\b/.test(line)) continue;
      if (/^subgraph\b/.test(line)) continue;
      const assigned = /^class\s+([\w.,\s-]+?)\s+([\w-]+)$/.exec(line);
      if (assigned) {
        for (const id of assigned[1].split(",")) {
          const node = nodes.get(id.trim());
          if (node && KINDS.includes(assigned[2])) node.kind = assigned[2];
        }
        continue;
      }
      // `a -- text --> b` is `a -->|text| b`.
      const chain = line
        .replace(/--\s+([^-|>][^>]*?)\s+-->/g, "-->|$1|")
        .replace(/-\.\s+([^.|>][^>]*?)\s+\.->/g, "-.->|$1|")
        .split(ARROW);
      // [nodes, arrow, label, nodes, arrow, label, nodes …], where nodes may be `a & b`.
      const groups = [];
      for (let index = 0; index < chain.length; index += 3) {
        const found = chain[index]
          .split(/\s+&\s+/)
          .map(nodeIn)
          .filter(Boolean);
        if (found.length === 0) {
          groups.length = 0;
          break;
        }
        groups.push({ nodes: found.map(note), arrow: chain[index + 1], label: chain[index + 2] });
      }
      groups.forEach((group, index) => {
        const next = groups[index + 1];
        if (!next) return;
        for (const from of group.nodes) {
          for (const to of next.nodes) {
            edges.push({
              from: from.id,
              to: to.id,
              label: group.label ? unquote(group.label) : null,
              dashed: group.arrow.includes("."),
            });
          }
        }
      });
    }
  }
  return { direction, nodes: [...nodes.values()], edges };
}

/** The first Mermaid block of a Markdown text, or null. */
const mermaidIn = (text) =>
  /^```mermaid[ \t]*\r?\n([\s\S]*?)^```/m.exec(text ?? "")?.[1] ?? null;

/** The body of the `## Design` section of plan.md, or null. */
function designSection(plan) {
  const lines = (plan ?? "").split(/\r?\n/);
  const start = lines.indexOf("## Design");
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => line.startsWith("## "));
  return (end < 0 ? rest : rest.slice(0, end)).join("\n");
}

/** The design the planner drew in plan.md, or null when it drew none. */
export function plannedDesign(plan) {
  const block = mermaidIn(designSection(plan));
  if (block === null) return null;
  const design = parseFlowchart(block);
  return design.nodes.length > 0 ? design : null;
}

/** What is wrong with plan.md's design, for the pipeline to refuse, or null. */
export function designProblem(plan) {
  if (designSection(plan) === null) return "plan.md has no ## Design";
  const design = plannedDesign(plan);
  if (!design) return "plan.md: ## Design has no Mermaid flowchart with a box in it";
  const unmarked = design.nodes.filter((node) => !node.kind).map((node) => node.id);
  if (unmarked.length > 0) {
    return `plan.md: ## Design must mark every box new, changed, reused or removed, as a[src/a.ts]:::new; unmarked: ${unmarked.join(", ")}`;
  }
  return null;
}

// ---- The design the branch has ------------------------------------------------------------------

const CODE = /\.(?:[cm]?[jt]sx?|vue|svelte)$/;
const IMPORT =
  /(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s+['"]([^'"]+)['"]/gm;

/** The modules a JavaScript or TypeScript file imports, as written. */
export function importsIn(text) {
  return [...(text ?? "").matchAll(IMPORT)].map((match) => match.slice(1).find(Boolean));
}

/** A path with its . and .. folded, from the repository's root. */
function fold(path) {
  const parts = [];
  for (const part of path.split("/")) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return parts.join("/");
}

const ENDINGS = ["", ".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".mts", ".vue", ".svelte"];

/** The file a relative import names, among `files`, or null: a package, or an alias, is not followed. */
export function resolveImport(from, specifier, files) {
  if (!specifier?.startsWith(".")) return null;
  const base = fold(`${from.split("/").slice(0, -1).join("/")}/${specifier}`);
  // TypeScript names its own files by the JavaScript they become.
  const stems = [base, base.replace(/\.js$/, ""), base.replace(/\.mjs$/, ".mts"), base.replace(/\.jsx$/, ".tsx")];
  for (const stem of stems) {
    for (const ending of ENDINGS) {
      if (files.has(`${stem}${ending}`)) return `${stem}${ending}`;
    }
    for (const ending of ENDINGS.slice(1)) {
      if (files.has(`${stem}/index${ending}`)) return `${stem}/index${ending}`;
    }
  }
  return null;
}

const STATUS = { A: "new", D: "removed" };

/**
 * The design a branch has: a box for each file it adds, changes or removes, and for each file of the
 * repository those import, and an arrow for each import between them. `changes` is [{ path, status }]
 * as git diff --name-status gives it; `files`, every file of the branch; `read(path)`, a file's text.
 * `ignore(path)` leaves out what is no part of the design, such as tests.
 */
export function builtDesign(changes, { files = new Set(), read = () => null, ignore = () => false, reused = 8 } = {}) {
  const shown = changes.filter(({ path }) => !ignore(path));
  const ids = new Map();
  const nodes = [];
  const add = (path, kind) => {
    if (!ids.has(path)) {
      ids.set(path, `n${nodes.length}`);
      nodes.push({ id: `n${nodes.length}`, label: path, kind, shape: "box" });
    }
    return ids.get(path);
  };
  for (const { path, status } of shown) add(path, STATUS[status[0]] ?? "changed");
  const edges = [];
  let extra = 0;
  for (const { path, status } of shown) {
    if (status[0] === "D" || !CODE.test(path)) continue;
    for (const specifier of importsIn(read(path))) {
      const target = resolveImport(path, specifier, files);
      if (!target || target === path || ignore(target)) continue;
      if (!ids.has(target)) {
        if (extra >= reused) continue;
        extra += 1;
        add(target, "reused");
      }
      const edge = { from: ids.get(path), to: ids.get(target), label: null, dashed: false };
      if (!edges.some((one) => one.from === edge.from && one.to === edge.to)) edges.push(edge);
    }
  }
  return { direction: "LR", nodes, edges };
}

// ---- Planned against built ----------------------------------------------------------------------

/** The path a box's label names, such as src/auth/rate-limit.ts, or null for a box named in words. */
export function pathIn(label) {
  return /[\w@.-]+(?:\/[\w@.[\]-]+)+|[\w@-]+\.[A-Za-z][A-Za-z0-9]{0,5}\b/.exec(label ?? "")?.[0] ?? null;
}

const same = (a, b) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);

/**
 * Where the branch left the plan: files it touched that the plan did not draw, files the plan meant to
 * add, change or remove that it did not, a file done otherwise than planned, and imports between drawn
 * files that the plan has no arrow for. Only boxes named by a path count.
 */
export function driftOf(planned, built) {
  const drawn = planned.nodes.map((node) => ({ ...node, path: pathIn(node.label) })).filter((node) => node.path);
  const touched = built.nodes.filter((node) => node.kind !== "reused");
  const planOf = (path) => drawn.find((node) => same(node.path, path));
  const unplanned = touched.filter((node) => !planOf(node.label)).map(({ label, kind }) => ({ path: label, kind }));
  const untouched = drawn
    .filter((node) => node.kind !== "reused" && !touched.some((one) => same(node.path, one.label)))
    .map(({ path, kind }) => ({ path, kind }));
  const otherwise = touched.flatMap((node) => {
    const plan = planOf(node.label);
    return plan && plan.kind !== node.kind ? [{ path: node.label, planned: plan.kind, built: node.kind }] : [];
  });
  const labelOf = new Map(built.nodes.map((node) => [node.id, node.label]));
  const linked = (a, b) =>
    planned.edges.some(({ from, to }) => (from === a && to === b) || (from === b && to === a));
  const links = built.edges.flatMap(({ from, to }) => {
    const [a, b] = [planOf(labelOf.get(from)), planOf(labelOf.get(to))];
    return a && b && a.id !== b.id && !linked(a.id, b.id) ? [{ from: labelOf.get(from), to: labelOf.get(to) }] : [];
  });
  return { unplanned, untouched, otherwise, links };
}

/** Whether the branch is as the plan drew it. */
export const asPlanned = ({ unplanned, untouched, otherwise, links }) =>
  unplanned.length + untouched.length + otherwise.length + links.length === 0;

// The colours GitHub draws each kind in, when the design is pasted into a pull request.
const CLASSES = [
  "classDef new fill:#e6f4ea,stroke:#1e7e34,stroke-width:2px",
  "classDef changed fill:#fff4e0,stroke:#b26b00,stroke-width:2px",
  "classDef reused fill:#f4f4f4,stroke:#8a8a8a,stroke-dasharray:4 3",
  "classDef removed fill:#fdecea,stroke:#b3261e,stroke-dasharray:4 3",
];

/** A design as a Mermaid flowchart, for Markdown. */
export function toMermaid({ direction, nodes, edges }) {
  const quoted = (text) => `"${String(text).replace(/"/g, "'")}"`;
  const open = { store: ["[(", ")]"], round: ["(", ")"], choice: ["{", "}"], box: ["[", "]"] };
  return [
    `flowchart ${direction}`,
    ...nodes.map(({ id, label, kind, shape }) => {
      const [left, right] = open[shape] ?? open.box;
      return `  ${id}${left}${quoted(label)}${right}${kind ? `:::${kind}` : ""}`;
    }),
    ...edges.map(({ from, to, label, dashed }) => `  ${from} ${dashed ? "-.->" : "-->"}${label ? `|${quoted(label)}|` : ""} ${to}`),
    ...CLASSES.map((line) => `  ${line}`),
  ].join("\n");
}

// ---- As Markdown ---------------------------------------------------------------------------------

const fence = (text) => `\`\`\`mermaid\n${text}\n\`\`\``;

/** The drift as a list, a line per place the branch left the plan. */
export function driftLines({ unplanned, untouched, otherwise, links }) {
  const lines = [
    ...unplanned.map(({ path, kind }) => `- \`${path}\` is ${kind}, and the plan did not draw it.`),
    ...untouched.map(({ path, kind }) => `- \`${path}\` was planned as ${kind}, and the branch did not touch it.`),
    ...otherwise.map(({ path, planned, built }) => `- \`${path}\` was planned as ${planned}, and is ${built}.`),
    ...links.map(({ from, to }) => `- \`${from}\` imports \`${to}\`, and the plan has no arrow between them.`),
  ];
  return lines.length > 0
    ? lines.join("\n")
    : "Nowhere: the branch touched the files the plan drew, as it drew them.";
}

/** The planned design, the built one and where they part, as Markdown. */
export function designReport(planned, built) {
  return [
    "### As planned",
    planned ? fence(toMermaid(planned)) : "The plan drew no design.",
    ...(built ? ["### As built", fence(toMermaid(built))] : []),
    ...(planned && built ? ["### Where the branch left the plan", driftLines(driftOf(planned, built))] : []),
  ].join("\n\n");
}
