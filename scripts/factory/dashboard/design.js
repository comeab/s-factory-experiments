// A job's design, drawn: the one the planner drew in plan.md and the one its branch has, as boxes and
// arrows, with where the branch left the plan marked on both. The server reads both designs
// (design.mjs); this lays them out in layers along the arrows and draws them as SVG, styled by class,
// so the page's policy against inline styles holds.
import { el, markdown } from "./dom.js";

const NS = "http://www.w3.org/2000/svg";
const CHAR = 7.3; // the width of a character of the labels, at their size
const PAD_X = 12;
const PAD_Y = 9;
const LINE = 16;
const TAG = 16; // the row the kind is written on
const GAP_LAYER = 72;
const GAP_NODE = 20;
const MARGIN = 12;
const WRAP = 24;
const LABEL_CHAR = 6.4; // the width of a character of an arrow's label
const LABEL_MOST = 28; // an arrow's label is cut to this many characters; its title has it whole
const SHRINK = 0.75; // a wide diagram is drawn down to this much of its size before it scrolls

const KINDS = ["new", "changed", "reused", "removed"];
const KIND_WORDS = { new: "new", changed: "changed", reused: "reused", removed: "removed" };

/** An SVG element. Text goes in as text. */
function svg(tag, attributes = {}, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value !== null && value !== undefined) node.setAttribute(name, String(value));
  }
  node.append(...children.flat().filter((child) => child !== null && child !== undefined));
  return node;
}

/** The path a box's label names, as design.mjs reads it. */
const pathIn = (label) =>
  /[\w@.-]+(?:\/[\w@.[\]-]+)+|[\w@-]+\.[A-Za-z][A-Za-z0-9]{0,5}\b/.exec(label ?? "")?.[0] ?? null;
const same = (a, b) => a === b || a.endsWith(`/${b}`) || b.endsWith(`/${a}`);

/** A label in lines: a long path as its folder and its file, words wrapped. */
function linesOf(label) {
  if (label.length <= WRAP) return [label];
  const slash = label.lastIndexOf("/");
  if (slash > 0 && !label.includes(" ")) return [label.slice(0, slash + 1), label.slice(slash + 1)];
  const lines = [""];
  for (const word of label.split(/\s+/)) {
    if (lines.at(-1) && `${lines.at(-1)} ${word}`.length > WRAP) lines.push(word);
    else lines[lines.length - 1] = lines.at(-1) ? `${lines.at(-1)} ${word}` : word;
  }
  return lines;
}

/** An arrow's label as drawn: cut short, and its width. */
function wordsOf(edge, unplanned) {
  const whole = edge.label ?? (unplanned ? "not in the plan" : null);
  if (!whole) return null;
  const text = whole.length > LABEL_MOST ? `${whole.slice(0, LABEL_MOST - 1).trimEnd()}…` : whole;
  return { text, width: text.length * LABEL_CHAR + 8 };
}

// ---- Layout ------------------------------------------------------------------------------------

/**
 * Each box's layer, the longest way along the arrows from a box nothing points to. An arrow that
 * closes a loop is left out of it.
 */
function layersOf(nodes, edges) {
  const out = new Map(nodes.map((node) => [node.id, []]));
  const state = new Map();
  const forward = [];
  const visit = (id) => {
    state.set(id, "open");
    for (const edge of edges.filter((one) => one.from === id)) {
      if (!out.has(edge.to)) continue;
      if (state.get(edge.to) === "open") continue; // closes a loop
      forward.push(edge);
      if (!state.has(edge.to)) visit(edge.to);
    }
    state.set(id, "done");
  };
  for (const node of nodes) if (!state.has(node.id)) visit(node.id);
  const layer = new Map(nodes.map((node) => [node.id, 0]));
  // Longest path: as many passes as boxes is enough for any acyclic graph.
  for (let pass = 0; pass < nodes.length; pass += 1) {
    let moved = false;
    for (const { from, to } of forward) {
      if (layer.get(to) < layer.get(from) + 1) {
        layer.set(to, layer.get(from) + 1);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return layer;
}

/** The boxes of each layer, ordered so that arrows cross as little as a few sweeps can make them. */
function orderOf(nodes, edges, layer) {
  const count = Math.max(...layer.values()) + 1;
  const rows = Array.from({ length: count }, (_, index) =>
    nodes.filter((node) => layer.get(node.id) === index).map((node) => node.id),
  );
  const position = () => new Map(rows.flatMap((row) => row.map((id, index) => [id, index])));
  const sweep = (index, neighbour) => {
    const at = position();
    const weight = (id) => {
      const near = edges
        .map((edge) => (neighbour === "before" ? edge.to === id && edge.from : edge.from === id && edge.to))
        .filter((other) => other && layer.get(other) === index + (neighbour === "before" ? -1 : 1));
      return near.length > 0 ? near.reduce((sum, other) => sum + at.get(other), 0) / near.length : at.get(id);
    };
    const weights = new Map(rows[index].map((id) => [id, weight(id)]));
    rows[index].sort((a, b) => weights.get(a) - weights.get(b));
  };
  for (let round = 0; round < 4; round += 1) {
    for (let index = 1; index < count; index += 1) sweep(index, "before");
    for (let index = count - 2; index >= 0; index -= 1) sweep(index, "after");
  }
  return rows;
}

/** How wide a box must be for its kind and its flag on one row. */
const headWidth = (kind, flag) => (kind.length + 1) * 7 + (flag ? flag.length * 6 + 12 : 0);

/**
 * Where every box goes, and the size of the whole. An arrow that skips layers goes through a
 * waypoint in each layer it crosses, ordered with the boxes, so that it passes between them. The
 * gap after a layer is wide enough for the labels of the arrows that leave it, written in that gap.
 */
function layout(design, { flags = new Map(), odd = new Set(), bands = new Map() } = {}) {
  const sized = new Map(
    design.nodes.map((node) => {
      const lines = linesOf(node.label);
      const longest = Math.max(...lines.map((line) => line.length), 14);
      const w = Math.max(longest * CHAR, headWidth(node.kind ?? "reused", flags.get(node.id)));
      return [node.id, { ...node, lines, w: Math.round(w + 2 * PAD_X), h: lines.length * LINE + TAG + 2 * PAD_Y }];
    }),
  );
  const layer = layersOf(design.nodes, design.edges);
  const across = design.direction === "LR" || design.direction === "RL";
  // Waypoints: an arrow from layer 1 to layer 4 goes through one in layer 2 and one in layer 3.
  const ways = new Map();
  const links = [];
  for (const edge of design.edges) {
    if (!sized.has(edge.from) || !sized.has(edge.to)) continue;
    const [a, b] = [layer.get(edge.from), layer.get(edge.to)];
    if (b <= a + 1) {
      links.push(edge);
      continue;
    }
    const chain = [];
    for (let index = a + 1; index < b; index += 1) {
      const id = `~${ways.size}~${index}`;
      sized.set(id, { id, way: true, w: across ? 0 : 8, h: across ? 8 : 0 });
      layer.set(id, index);
      chain.push(id);
    }
    ways.set(edge, chain);
    [edge.from, ...chain, edge.to].slice(1).forEach((id, index, rest) =>
      links.push({ from: index ? rest[index - 1] : edge.from, to: id }),
    );
  }
  const all = [...sized.values()];
  const rows = orderOf(all, links, layer);
  // Along the arrows: each layer as deep as its largest box. Across: the boxes of a layer, centred.
  const depth = rows.map((row) => Math.max(0, ...row.map((id) => (across ? sized.get(id).w : sized.get(id).h))));
  const breadth = rows.map((row) =>
    row.reduce((sum, id) => sum + (across ? sized.get(id).h : sized.get(id).w), 0) + GAP_NODE * (row.length - 1),
  );
  const widest = Math.max(...breadth);
  // The labels of the arrows that leave a layer are written in the gap after it, in bands along
  // the arrows, so that two labels side by side can be put one past the other.
  const LABEL_H = 16;
  const extents = rows.map((_, index) => {
    const sizes = [];
    for (const edge of design.edges) {
      if (layer.get(edge.from) !== index || !(layer.get(edge.to) > index)) continue;
      const words = wordsOf(edge, odd.has(`${edge.from} ${edge.to}`));
      if (!words) continue;
      const band = bands.get(edge) ?? 0;
      sizes[band] = Math.max(sizes[band] ?? 0, across ? words.width : LABEL_H);
    }
    return Array.from(sizes, (size) => size ?? 0);
  });
  const gaps = extents.map((sizes) =>
    Math.max(GAP_LAYER, sizes.length ? 32 + sizes.reduce((sum, size) => sum + size, 0) + 6 * (sizes.length - 1) : 0),
  );
  const starts = [];
  let along = MARGIN;
  rows.forEach((row, index) => {
    starts.push(along);
    let side = MARGIN + (widest - breadth[index]) / 2;
    for (const id of row) {
      const box = sized.get(id);
      // A waypoint spans its layer, so the arrow runs straight through it.
      if (box.way) box[across ? "w" : "h"] = depth[index];
      if (across) {
        Object.assign(box, { x: along + (depth[index] - box.w) / 2, y: side });
        side += box.h + GAP_NODE;
      } else {
        Object.assign(box, { x: side, y: along + (depth[index] - box.h) / 2 });
        side += box.w + GAP_NODE;
      }
    }
    along += depth[index] + gaps[index];
  });
  const length = along - gaps.at(-1) + MARGIN;
  // Where each band of each gap is, along the arrows: the labels of its arrows go there.
  const flip = design.direction === "RL" || design.direction === "BT";
  const middles = rows.map((_, index) => {
    const sizes = extents[index];
    const used = sizes.reduce((sum, size) => sum + size, 0) + 6 * Math.max(0, sizes.length - 1);
    let at = starts[index] + depth[index] + (gaps[index] - used) / 2;
    return sizes.map((size) => {
      const middle = at + size / 2;
      at += size + 6;
      return flip ? length - middle : middle;
    });
  });
  if (flip) {
    for (const box of sized.values()) {
      if (across) box.x = length - box.x - box.w;
      else box.y = length - box.y - box.h;
    }
  }
  return {
    boxes: new Map([...sized].filter(([, box]) => !box.way)),
    ways: new Map([...ways].map(([edge, chain]) => [edge, chain.map((id) => sized.get(id))])),
    layer,
    across,
    middles,
    width: across ? length : widest + 2 * MARGIN,
    height: across ? widest + 2 * MARGIN + LINE : length + LINE,
  };
}

/**
 * An arrow's path between two boxes, through its waypoints, as the curves it is drawn with and the
 * straight runs between them. Forward from side to side; back or level, around below.
 */
function route(from, to, across, forward, ways = []) {
  if (forward) {
    // Which way the layers run: right or down, unless the design is drawn the other way round.
    const sign = across ? Math.sign(to.x - from.x) || 1 : Math.sign(to.y - from.y) || 1;
    const sides = (box) => {
      const middle = across ? box.y + box.h / 2 : box.x + box.w / 2;
      const [near, far] = across ? [box.x, box.x + box.w] : [box.y, box.y + box.h];
      const [enter, leave] = sign > 0 ? [near, far] : [far, near];
      return across ? { in: [enter, middle], out: [leave, middle] } : { in: [middle, enter], out: [middle, leave] };
    };
    const stops = [from, ...ways, to].map(sides);
    const pieces = [];
    for (let index = 0; index < stops.length - 1; index += 1) {
      const [x1, y1] = stops[index].out;
      const [x2, y2] = stops[index + 1].in;
      if (index > 0) pieces.push({ line: stops[index].out });
      const bend = Math.max(24, (across ? Math.abs(x2 - x1) : Math.abs(y2 - y1)) / 2) * sign;
      pieces.push({
        curve: across
          ? [x1, y1, x1 + bend, y1, x2 - bend, y2, x2, y2]
          : [x1, y1, x1, y1 + bend, x2, y2 - bend, x2, y2],
      });
    }
    return pieces;
  }
  // Back along the layers, or within one: out of the bottom (or the right) and in the same way.
  const [x1, y1, x2, y2] = across
    ? [from.x + from.w / 2, from.y + from.h, to.x + to.w / 2, to.y + to.h]
    : [from.x + from.w, from.y + from.h / 2, to.x + to.w, to.y + to.h / 2];
  const out = 36;
  return [{ curve: across ? [x1, y1, x1, y1 + out, x2, y2 + out, x2, y2] : [x1, y1, x1 + out, y1, x2 + out, y2, x2, y2] }];
}

/** The SVG path of a route. */
function pathOf(pieces) {
  const [x, y] = pieces[0].curve;
  return [
    `M${x},${y}`,
    ...pieces.map((piece) =>
      piece.line ? `L${piece.line[0]},${piece.line[1]}` : `C${piece.curve.slice(2, 4)} ${piece.curve.slice(4, 6)} ${piece.curve.slice(6)}`,
    ),
  ].join(" ");
}

/** The point of a cubic curve at t. */
const bezierAt = ([x1, y1, cx1, cy1, cx2, cy2, x2, y2], t) => {
  const u = 1 - t;
  const at = (a, b, c, d) => u * u * u * a + 3 * u * u * t * b + 3 * u * t * t * c + t * t * t * d;
  return [at(x1, cx1, cx2, x2), at(y1, cy1, cy2, y2)];
};

/**
 * Where an arrow's label goes: on the arrow, where it crosses `middle` along the layers (the gap
 * after the layer it leaves), or half way for an arrow that goes back.
 */
function labelAt(points, across, middle) {
  if (middle === null) return bezierAt(points, 0.5);
  const along = (t) => bezierAt(points, t)[across ? 0 : 1];
  const rising = along(1) >= along(0);
  let [low, high] = [0, 1];
  for (let step = 0; step < 24; step += 1) {
    const t = (low + high) / 2;
    if (along(t) < middle === rising) low = t;
    else high = t;
  }
  return bezierAt(points, (low + high) / 2);
}

/**
 * Which band of its gap each arrow's label goes in: the first where it overlaps no label already
 * there, across the arrows. Only labels that need a band past the first are in the map.
 */
function bandsOf(design, laid, odd) {
  const { boxes, ways, layer, across, middles } = laid;
  const gaps = new Map();
  for (const edge of design.edges) {
    const from = boxes.get(edge.from);
    const to = boxes.get(edge.to);
    if (!from || !to || !(layer.get(edge.to) > layer.get(edge.from))) continue;
    const words = wordsOf(edge, odd.has(`${edge.from} ${edge.to}`));
    if (!words) continue;
    const [x, y] = labelAt(route(from, to, across, true, ways.get(edge))[0].curve, across, middles[layer.get(edge.from)][0]);
    const half = across ? 8 + 3 : words.width / 2 + 3;
    const at = across ? y : x;
    const gap = layer.get(edge.from);
    gaps.set(gap, [...(gaps.get(gap) ?? []), { edge, low: at - half, high: at + half }]);
  }
  const bands = new Map();
  for (const labels of gaps.values()) {
    const ends = [];
    for (const label of labels.sort((a, b) => a.low - b.low)) {
      let band = ends.findIndex((end) => end <= label.low);
      if (band === -1) band = ends.length;
      ends[band] = label.high;
      if (band > 0) bands.set(label.edge, band);
    }
  }
  return bands;
}

// ---- Drawing -----------------------------------------------------------------------------------

let drawn = 0;

/**
 * One design drawn as SVG. `flags` marks boxes by id with what differs from the other design, and
 * `odd` the arrows, as "from to" ids, that the plan has none for.
 */
function picture(design, titleId, { flags, odd }) {
  drawn += 1;
  const arrow = `arrow-${drawn}`;
  const oddArrow = `arrow-odd-${drawn}`;
  // Laid out once to see which labels would sit side by side and overlap, then again with those
  // put in bands one past the other.
  const first = layout(design, { flags, odd });
  const bands = bandsOf(design, first, odd);
  const { boxes, ways, layer, across, middles, width, height } = bands.size ? layout(design, { flags, odd, bands }) : first;
  const marker = (id, className) =>
    svg(
      "marker",
      { id, viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" },
      svg("path", { d: "M0,0 L10,5 L0,10 z", class: className }),
    );
  const edges = design.edges
    .filter(({ from, to }) => boxes.has(from) && boxes.has(to))
    .map((edge) => {
      const from = boxes.get(edge.from);
      const to = boxes.get(edge.to);
      const forward = layer.get(edge.to) > layer.get(edge.from);
      const pieces = route(from, to, across, forward, ways.get(edge));
      const unplanned = odd.has(`${edge.from} ${edge.to}`);
      const words = wordsOf(edge, unplanned);
      const [mx, my] = labelAt(pieces[0].curve, across, forward ? middles[layer.get(edge.from)][bands.get(edge) ?? 0] ?? null : null);
      const said = `${from.label} to ${to.label}${edge.label ? `: ${edge.label}` : ""}${unplanned ? ", not in the plan" : ""}`;
      return svg(
        "g",
        { class: ["edge", edge.dashed ? "dashed" : "", unplanned ? "odd" : ""].join(" ").trim() },
        svg("title", {}, said),
        svg("path", {
          d: pathOf(pieces),
          "marker-end": `url(#${unplanned ? oddArrow : arrow})`,
        }),
        words
          ? svg(
              "g",
              { class: "edge-label" },
              svg("rect", { x: mx - words.width / 2, y: my - 9, width: words.width, height: 16, rx: 3 }),
              svg("text", { x: mx, y: my + 3.5, "text-anchor": "middle" }, words.text),
            )
          : null,
      );
    });
  const nodes = [...boxes.values()].map((box) => {
    const flag = flags.get(box.id);
    const kind = KINDS.includes(box.kind) ? box.kind : "reused";
    const node = svg(
      "g",
      {
        class: ["box", `kind-${kind}`, `shape-${box.shape ?? "box"}`, flag ? "flagged" : ""].join(" ").trim(),
        transform: `translate(${box.x},${box.y})`,
        tabindex: 0,
        role: "img",
        "aria-label": `${box.label}, ${KIND_WORDS[kind]}${flag ? `, ${flag}` : ""}`,
      },
      svg("title", {}, `${box.label} (${KIND_WORDS[kind]})${flag ? `: ${flag}` : ""}`),
      svg("rect", { width: box.w, height: box.h, rx: box.shape === "round" ? box.h / 2 : box.shape === "store" ? 14 : 6 }),
      svg("text", { class: "tag", x: PAD_X, y: PAD_Y + 10 }, KIND_WORDS[kind]),
      flag ? svg("text", { class: "flag", x: box.w - PAD_X, y: PAD_Y + 10, "text-anchor": "end" }, flag) : null,
      svg(
        "text",
        { class: "label" },
        box.lines.map((line, index) =>
          svg(
            "tspan",
            {
              x: PAD_X,
              y: PAD_Y + TAG + 12 + index * LINE,
              class: index === box.lines.length - 1 ? "last" : "first",
            },
            line,
          ),
        ),
      ),
    );
    return node;
  });
  const figure = svg(
    "svg",
    { width, height, viewBox: `0 0 ${width} ${height}`, role: "group", "aria-labelledby": titleId },
    svg("defs", {}, marker(arrow, "arrowhead"), marker(oddArrow, "arrowhead odd")),
    svg("g", { class: "edges" }, edges),
    svg("g", { class: "boxes" }, nodes),
  );
  // Narrower than the page, the diagram shrinks to fit, to a point; past it, it scrolls.
  figure.style.setProperty("min-width", `${Math.round(width * SHRINK)}px`);
  return { figure, least: width * SHRINK };
}

const TURNED = { LR: "TD", RL: "BT" };

/**
 * A design as a figure, with its title and its list. Drawn from left to right and too wide for the
 * page even shrunk, it is drawn from top to bottom instead, and back when the page is wide enough.
 */
function diagram(design, title, marked = {}) {
  const options = { flags: marked.flags ?? new Map(), odd: marked.odd ?? new Set() };
  const titleId = `design-title-${drawn + 1}`;
  const wide = picture(design, titleId, options);
  const frame = el("div", { className: "diagram", tabIndex: 0 }, wide.figure);
  const turn = TURNED[design.direction];
  if (turn && typeof ResizeObserver === "function") {
    let tall = null;
    new ResizeObserver(() => {
      const room = frame.clientWidth;
      if (room === 0) return;
      const fits = wide.least <= room;
      const shown = frame.firstChild;
      if (!fits && shown === wide.figure) {
        tall ??= picture({ ...design, direction: turn }, titleId, options);
        frame.replaceChildren(tall.figure);
      } else if (fits && tall && shown === tall.figure) {
        frame.replaceChildren(wide.figure);
      }
    }).observe(frame);
  }
  return el(
    "figure",
    { className: "design" },
    el("figcaption", { id: titleId }, title),
    frame,
    listView(design, options.flags),
  );
}

/** The same design as a list, for a screen reader and for copying. */
function listView(design, flags) {
  const labelOf = new Map(design.nodes.map((node) => [node.id, node.label]));
  return el(
    "details",
    { className: "table-view" },
    el("summary", {}, "The design as a list"),
    el(
      "ul",
      {},
      design.nodes.map((node) => {
        const goes = design.edges.filter((edge) => edge.from === node.id).map((edge) => labelOf.get(edge.to));
        return el(
          "li",
          {},
          el("code", {}, node.label),
          ` — ${KIND_WORDS[node.kind] ?? "unmarked"}`,
          flags.get(node.id) ? `, ${flags.get(node.id)}` : "",
          goes.length > 0 ? [". Uses ", goes.flatMap((label, index) => [index ? ", " : "", el("code", {}, label)]), "."] : ".",
        );
      }),
    ),
  );
}

/** A key to the kinds a design shows. */
const legend = (kinds) =>
  el(
    "ul",
    { className: "design-legend", ariaLabel: "Key" },
    KINDS.filter((kind) => kinds.has(kind)).map((kind) =>
      el("li", {}, el("span", { className: `swatch kind-${kind}`, ariaHidden: "true" }), KIND_WORDS[kind]),
    ),
  );

/** What on each design differs from the other: boxes and arrows, by id. */
function marks(planned, built, drift) {
  const plannedFlags = new Map();
  const builtFlags = new Map();
  const odd = new Set();
  if (!planned || !built || !drift) return { plannedFlags, builtFlags, odd };
  const plannedOf = (path) => planned.nodes.find((node) => pathIn(node.label) && same(pathIn(node.label), path));
  const builtOf = (path) => built.nodes.find((node) => same(node.label, path));
  for (const { path } of drift.untouched) {
    const node = plannedOf(path);
    if (node) plannedFlags.set(node.id, "not built");
  }
  for (const { path } of drift.unplanned) {
    const node = builtOf(path);
    if (node) builtFlags.set(node.id, "not in the plan");
  }
  for (const { path, planned: was, built: is } of drift.otherwise) {
    const a = plannedOf(path);
    const b = builtOf(path);
    if (a) plannedFlags.set(a.id, `built as ${is}`);
    if (b) builtFlags.set(b.id, `planned as ${was}`);
  }
  for (const { from, to } of drift.links) {
    const a = builtOf(from);
    const b = builtOf(to);
    if (a && b) odd.add(`${a.id} ${b.id}`);
  }
  return { plannedFlags, builtFlags, odd };
}

/** The drift as sentences. */
function driftList(drift) {
  const items = [
    ...drift.unplanned.map(({ path, kind }) => [el("code", {}, path), ` is ${kind}, and the plan did not draw it.`]),
    ...drift.untouched.map(({ path, kind }) => [el("code", {}, path), ` was planned as ${kind}, and the branch did not touch it.`]),
    ...drift.otherwise.map(({ path, planned, built }) => [el("code", {}, path), ` was planned as ${planned}, and is ${built}.`]),
    ...drift.links.map(({ from, to }) => [el("code", {}, from), " imports ", el("code", {}, to), ", and the plan has no arrow between them."]),
  ];
  if (items.length === 0) {
    return el("p", { className: "as-planned" }, "As planned: the branch touched the files the plan drew, as it drew them.");
  }
  return el("ul", { className: "drift" }, items.map((item) => el("li", {}, item)));
}

/** A job's designs, for its page: planned, built, and where they part. */
export function designView(data, job) {
  const { planned, built, drift } = data;
  const { plannedFlags, builtFlags, odd } = marks(planned, built, drift);
  const kinds = new Set([...(planned?.nodes ?? []), ...(built?.nodes ?? [])].map((node) => node.kind));
  const review = data.review
    ? el(
        "p",
        { className: data.approved ? "meta" : "stuck" },
        data.approved
          ? `You approved this design before the build (${data.why}).`
          : job.stage === "needs-design"
            ? `It waits for your approval, as ${data.why}. Approve it above, or say what to change.`
            : `You see this design before the build, as ${data.why}.`,
      )
    : null;
  return el(
    "div",
    { className: "designs" },
    el("h2", {}, "Design"),
    review,
    planned || built ? legend(kinds) : null,
    planned
      ? diagram(planned, "As planned, in plan.md", { flags: plannedFlags })
      : el("p", {}, "The plan drew no design."),
    data.record
      ? el(
          "section",
          { className: "record" },
          el("h3", {}, "The decision it records, in adr.md"),
          el(
            "p",
            { className: "meta" },
            data.approved
              ? "You approved it with the design: the builder commits it as the project's next architecture decision record."
              : "Approving the design accepts it too: the builder then commits it as the project's next architecture decision record.",
          ),
          markdown(data.record),
        )
      : null,
    built
      ? diagram(built, "As built, from the branch's diff and imports", { flags: builtFlags, odd })
      : job.round > 0
        ? el("p", { className: "meta" }, "The branch cannot be read here, so its design is not drawn.")
        : el("p", { className: "meta" }, "Nothing is built yet: the design as built shows from the first build."),
    drift ? [el("h3", {}, "Where the branch left the plan"), driftList(drift)] : null,
    built
      ? el(
          "p",
          { className: "meta" },
          "Drawn from the files the branch adds, changes and removes, tests and documents left out, and the files they import. Imports are followed in JavaScript and TypeScript only.",
        )
      : null,
  );
}
