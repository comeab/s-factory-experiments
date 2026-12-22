// The assembly line, isometric: the same floor seen from above and turned, so that it has depth.
// The machines stand along the back wall with their crew in front, the rework belt runs behind the
// main one, and a job that waits on the developer is pulled off to a red pallet at the front, nearest
// the eye. A crate's size follows what its job has written, and crates that queue at a stop pile up.
//
// The floor and its machines are one drawing, scaled to the width of the page. The crates and the
// crew stand over it as elements of their own, placed in the drawing's units, so that a crate glides
// from stop to stop and stays a link a keyboard reaches.
import { repeat } from "/vendor/lit-html/directives/repeat.js";
import { unsafeHTML } from "/vendor/lit-html/directives/unsafe-html.js";
import { html, nothing, render, svg } from "/vendor/lit-html/lit-html.js";
import { crewMoods, MOOD_WORDS } from "../crew.js";
import { faceSvg } from "../faces.js";
import { ASKING, gateVerdict, lamps, placeJobs, STOPS } from "../line.js";
import { copy as LINE_COPY, SAYS } from "./assembly-line.js";
import { said, sayFrom, stats, ticker, vars } from "./floor.js";
import {
  boxFaces,
  crateBox,
  crateFaces,
  crateSpots,
  FLOOR,
  ON_FLOOR,
  ON_FRONT,
  PITCH,
  PLAN,
  project,
  stopX,
  viewBox,
} from "./iso.js";

const STEEL = "#8a94a6";
const DARK = "#3b4252";
const YELLOW = "#f2c230";
const ORANGE = "#e8590c";
const BLUE = "#2856a8";
const WOOD = "#c08a4e";
const CONCRETE = "#cfcbc2";
const WHITE = "#f1f3f5";

/** A colour, lighter (above 1) or darker (below). */
function shade(hex, by) {
  const channel = (at) => Math.max(0, Math.min(255, Math.round(parseInt(hex.slice(at, at + 2), 16) * by)));
  return `#${[1, 3, 5].map((at) => channel(at).toString(16).padStart(2, "0")).join("")}`;
}

/** A box on the floor, lit from above and from the start of the line. */
const block = (x, y, z, w, d, h, color, kind = "") => {
  const { top, front, side } = boxFaces(x, y, z, w, d, h);
  return svg`<g class="block ${kind}">
    <polygon points=${top} fill=${shade(color, 1.14)}/>
    <polygon points=${front} fill=${color}/>
    <polygon points=${side} fill=${shade(color, 0.76)}/>
  </g>`;
};

const matrix = ([a, b, c, d], [e, f]) => `matrix(${a} ${b} ${c} ${d} ${e.toFixed(1)} ${f.toFixed(1)})`;
/** A flat drawing laid on the floor at a height, from a point of it: across along the line, down towards the viewer. */
const onFloor = (x, y, z, content, kind = "") =>
  svg`<g class=${kind} transform=${matrix(ON_FLOOR, project(x, y, z))}>${content}</g>`;
/** A flat drawing on a wall facing the viewer, from its top left corner: across along the line, down. */
const onFront = (x, y, z, content, kind = "") =>
  svg`<g class=${kind} transform=${matrix(ON_FRONT, project(x, y, z))}>${content}</g>`;

const legs = (x, y, w, d, h, color = DARK) =>
  [
    [x, y],
    [x + w - 3, y],
    [x, y + d - 3],
    [x + w - 3, y + d - 3],
  ].map(([lx, ly]) => block(lx, ly, 0, 3, 3, h, color));

const VERDICT_LIGHT = { PASS: "#3fb950", FAIL: "#e5534b" };

/** Each stop's machine, drawn from the back of its plot to the front. */
const MACHINES = {
  intake: (x) => svg`
    ${block(x + 8, 4, 0, 74, 50, 74, "#6b7385")}
    ${block(x + 5, 2, 74, 80, 54, 5, YELLOW)}
    ${onFront(x + 20, 54, 60, svg`
      <rect width="50" height="60" fill="#aab2bf"/>
      ${[1, 2, 3, 4, 5, 6, 7].map((n) => svg`<path d="M0 ${n * 7.5}h50" stroke="#6b7385" stroke-width="1.2"/>`)}
      <rect y="52" width="50" height="8" fill="#2b303a"/>`)}
    ${block(x + 90, 30, 0, 22, 18, 22, WOOD)}
    ${block(x + 94, 33, 22, 14, 11, 1, WHITE)}`,
  plan: (x) => svg`
    ${legs(x + 22, 10, 72, 38, 34)}
    ${block(x + 20, 8, 34, 76, 42, 4, BLUE)}
    ${onFloor(x + 24, 12, 38, svg`
      ${[8, 16, 24, 32].map((v) => svg`<path d="M0 ${v}h68" stroke="#9ec1f5" stroke-width="0.8"/>`)}
      ${[17, 34, 51].map((u) => svg`<path d="M${u} 0v34" stroke="#9ec1f5" stroke-width="0.8"/>`)}
      <circle cx="40" cy="18" r="8" fill="none" stroke="#fff" stroke-width="1.4" stroke-dasharray="3 2"/>`)}
    ${block(x + 98, 14, 0, 4, 4, 62, DARK)}
    ${block(x + 80, 14, 60, 22, 10, 5, YELLOW)}`,
  build: (x) => {
    const joint = (px, py, pz, r) => {
      const [a, b] = project(px, py, pz);
      return svg`<circle cx=${a} cy=${b} r=${r} fill=${DARK}/>`;
    };
    const arm = [project(x + 84, 28, 18), project(x + 74, 28, 68), project(x + 44, 30, 30)]
      .map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`)
      .join(" ");
    const [tipX, tipY] = project(x + 42, 30, 24);
    return svg`
      ${block(x + 18, 14, 0, 34, 28, 20, STEEL)}
      ${block(x + 70, 14, 0, 28, 28, 16, YELLOW)}
      <polyline points=${arm} fill="none" stroke=${DARK} stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/>
      <polyline points=${arm} fill="none" stroke=${YELLOW} stroke-width="9" stroke-linecap="round" stroke-linejoin="round"/>
      ${joint(x + 84, 28, 18, 6)}${joint(x + 74, 28, 68, 5)}
      <g class="spark" transform="translate(${tipX.toFixed(1)} ${tipY.toFixed(1)})">
        <path d="M0 0l-11-7M0 0l11-8M0 0l-14 2M0 0l14 3M0 0l-5-13M0 0l6-13" stroke=${ORANGE} stroke-width="2" stroke-linecap="round"/>
        <circle r="4" fill=${YELLOW}/>
      </g>`;
  },
  gate: (x, { gate }) => svg`
    ${block(x + 18, 10, 0, 10, 40, 84, STEEL)}
    ${block(x + 94, 10, 0, 10, 40, 84, STEEL)}
    ${block(x + 14, 8, 84, 94, 44, 12, DARK)}
    ${onFront(x + 14, 52, 96, svg`
      <path d="M4 6h86" stroke=${YELLOW} stroke-width="4" stroke-dasharray="8 6"/>
      <circle cx="47" cy="6" r="5" fill=${VERDICT_LIGHT[gate] ?? YELLOW} stroke="#fff" stroke-width="1.2"/>`)}
    ${onFront(x + 28, 50, 84, svg`
      <rect width="66" height="84" fill="#7cc4ff" class="beam"/>
      <rect width="66" height="3" fill="#7cc4ff" class="scan"/>`)}`,
  review: (x) => svg`
    ${legs(x + 6, 24, 112, 28, 30)}
    ${block(x + 4, 22, 30, 116, 32, 5, WOOD)}
    ${[0, 1, 2, 3].map(
      (n) => svg`<g class="stamper">${block(x + 12 + n * 28, 32, 35, 12, 12, 8, ORANGE)}${block(x + 16 + n * 28, 36, 43, 4, 4, 8, DARK)}</g>`,
    )}`,
  verify: (x) => {
    const [a, b] = project(x + 96, 38, 44);
    return svg`
      ${legs(x + 50, 22, 64, 30, 30)}
      ${block(x + 48, 20, 30, 68, 34, 5, WOOD)}
      ${block(x + 60, 26, 35, 28, 20, 2, WHITE)}
      ${onFloor(x + 63, 29, 37, svg`
        ${[4, 10, 16].map((v) => svg`<path d="M1 ${v}l2 2 3-4M9 ${v}h12" stroke=${DARK} stroke-width="1.2" fill="none"/>`)}`)}
      <g class="loupe" transform="translate(${a.toFixed(1)} ${b.toFixed(1)})">
        <ellipse rx="10" ry="6" fill="#cfe8ff" fill-opacity="0.6" stroke=${DARK} stroke-width="3"/>
        <path d="M8 4l9 6" stroke=${DARK} stroke-width="4" stroke-linecap="round"/>
      </g>`;
  },
  "hand-over": (x) => svg`
    ${block(x + 6, 4, 0, 112, 52, 20, "#9aa1ad")}
    ${onFront(x + 6, 56, 20, svg`<path d="M0 3h112" stroke=${YELLOW} stroke-width="5" stroke-dasharray="7 7"/>`)}
    ${block(x + 12, 10, 20, 34, 30, 6, WOOD)}
    ${block(x + 15, 13, 26, 28, 24, 22, "#d9a86a")}
    ${block(x + 62, 20, 20, 3, 18, 42, DARK)}
    ${block(x + 54, 24, 20, 8, 3, 2, DARK)}${block(x + 54, 33, 20, 8, 3, 2, DARK)}
    ${block(x + 65, 20, 20, 28, 20, 18, ORANGE)}
    ${block(x + 72, 22, 38, 14, 16, 14, DARK)}`,
  merged: (x, { served }) => svg`
    ${block(x + 4, 12, 10, 78, 36, 46, "#e9ecef")}
    ${onFront(x + 4, 48, 50, svg`<text x="39" y="22" text-anchor="middle" font-size="18" fill=${DARK} class="stencil">MAIN</text>`)}
    ${block(x + 84, 14, 10, 28, 32, 34, BLUE)}
    ${onFront(x + 98, 46, 40, svg`<rect width="12" height="10" fill="#cfe8ff"/>`)}
    ${onFront(x + 4, 48, 10, svg`
      ${[16, 62, 98].map((u) => svg`<circle cx=${u} cy="0" r="8" fill=${DARK}/><circle cx=${u} cy="0" r="3" fill=${STEEL}/>`)}`)}
    ${served
      ? onFront(x + 8, 30, 92, svg`
          <rect width="78" height="18" rx="3" fill="#3fb950" stroke=${DARK}/>
          <text x="39" y="13" text-anchor="middle" font-size="10" fill="#fff" class="stencil">ON TEST ENV</text>`, "served")
      : nothing}`,
  test: (x) => svg`
    ${onFloor(x + 66, 30, 0, svg`
      <circle r="34" fill="none" stroke=${DARK} stroke-width="12"/>
      <circle r="34" fill="none" stroke="#fff" stroke-width="1.2" stroke-dasharray="6 6"/>
      <g class="kart"><rect x="-6" y="-40" width="12" height="12" rx="2" fill=${ORANGE} stroke=${DARK}/></g>`)}
    ${block(x + 8, 4, 0, 3, 3, 40, DARK)}
    ${onFront(x + 11, 7, 40, svg`
      <path d="M0 0h18v12H0z" fill="#fff" stroke=${DARK} stroke-width="0.8"/>
      <path d="M0 0h4.5v6H0zM9 0h4.5v6H9zM4.5 6h4.5v6H4.5zM13.5 6h4.5v6h-4.5z" fill=${DARK}/>`)}`,
  done: (x) => svg`
    ${[10, 47].flatMap((y) => [block(x + 8, y, 0, 3, 3, 88, BLUE), block(x + 112, y, 0, 3, 3, 88, BLUE)])}
    ${PLAN.shelves.concat(86).map((z) => block(x + 8, 10, z - 3, 107, 40, 3, ORANGE))}`,
};

/** Who works at each stop, how far along its plot they stand, and how tall their face is. */
const CREW = {
  intake: [{ id: "intake", at: 100 }],
  plan: [{ id: "planner", at: 58 }],
  build: [{ id: "builder", at: 12 }],
  gate: [{ id: "gate", at: 61 }],
  review: [
    { id: "code", at: 18, size: 30 },
    { id: "architecture", at: 47, size: 30 },
    { id: "security", at: 76, size: 30 },
    { id: "interface", at: 105, size: 30 },
  ],
  verify: [{ id: "verifier", at: 30 }],
  "hand-over": [{ id: "courier", at: 30 }],
  test: [{ id: "tester", at: 112 }],
  done: [{ id: "analyst", at: 20 }],
};
const FACE = 38;
const BODY = 20;

/** The sign over a stop, on two posts behind its machine, with its andon lamp. */
const signPosts = (x) => svg`${block(x + 8, -10, 0, 3, 3, 112, DARK)}${block(x + PITCH - 12, -10, 0, 3, 3, 112, DARK)}`;
const sign = (x, words) => svg`
  <g class="board">${block(x + 4, -12, 112, PITCH - 8, 4, 20, "#23262d")}</g>
  ${onFront(x + 4, -8, 132, svg`
    <circle cx="9" cy="10" r="4.5" class="lamp"/>
    <text x=${(PITCH - 8) / 2 + 5} y="14" text-anchor="middle" font-size="10.5" class="sign-text">${words.toUpperCase()}</text>`)}`;

function station(stop, context) {
  const x = stopX(stop);
  const here = context.at[stop];
  return svg`<g class="iso-station ${stop} lamp-${context.lamp[stop]} ${here.working ? "busy" : ""}">
    ${signPosts(x)}
    ${MACHINES[stop](x, context)}
    ${(CREW[stop] ?? []).map(({ at, size = FACE }) => block(x + at - 5, PLAN.walkway - 4, 0, 10, 8, BODY * (size / FACE), "#2f5f9e"))}
    ${sign(x, LINE_COPY.stops[stop])}
  </g>`;
}

/** The floor, the belts, and the bays at the front. */
function ground(context, hidden) {
  const beltFrom = 6;
  const beltLength = (STOPS.length - 1) * PITCH - 12;
  const [beltBack, beltFront] = PLAN.belt;
  const reworkFrom = stopX("build") + 16;
  const reworkLength = stopX("review") + PITCH - 16 - reworkFrom;
  const done = stopX("done");
  const stripes = (length, depth) =>
    Array.from({ length: Math.ceil(length / 14) + 3 }, (_, n) =>
      svg`<rect x=${n * 14 - 28} width="7" height=${depth} fill="#2b303a" opacity="0.55"/>`,
    );
  return svg`
    ${block(FLOOR.x[0], FLOOR.y[0], -FLOOR.thick, FLOOR.x[1] - FLOOR.x[0], FLOOR.y[1] - FLOOR.y[0], FLOOR.thick, CONCRETE, "slab")}
    ${onFloor(FLOOR.x[0], 0, 0, svg`
      <path d="M0 ${PLAN.walkway - 10}h${FLOOR.x[1] - FLOOR.x[0]}M0 ${PLAN.pallet[0] - 8}h${FLOOR.x[1] - FLOOR.x[0]}"
        stroke=${YELLOW} stroke-width="3" stroke-dasharray="14 8"/>`)}
    ${block(reworkFrom, PLAN.rework[0], 0, reworkLength, PLAN.rework[1] - PLAN.rework[0], 5, STEEL, `rework ${context.rework ? "busy" : ""}`)}
    ${onFloor(reworkFrom, PLAN.rework[0], 5, svg`
      <clipPath id="iso-rework"><rect width=${reworkLength} height=${PLAN.rework[1] - PLAN.rework[0]}/></clipPath>
      <g clip-path="url(#iso-rework)"><g class="run back">${stripes(reworkLength, 12)}</g></g>
      <text x=${reworkLength - 76} y="9.5" font-size="9" font-weight="700" class="belt-words">${LINE_COPY.rework}</text>`)}
    ${block(beltFrom, beltBack, 0, beltLength, beltFront - beltBack, PLAN.beltTop, DARK, "belt")}
    ${onFloor(beltFrom, beltBack, PLAN.beltTop, svg`
      <clipPath id="iso-belt"><rect width=${beltLength} height=${beltFront - beltBack}/></clipPath>
      <rect width=${beltLength} height=${beltFront - beltBack} fill="#4a5262"/>
      <g clip-path="url(#iso-belt)"><g class="run">${stripes(beltLength, beltFront - beltBack)}</g></g>`)}
    ${STOPS.filter((stop) => context.at[stop].aside).map((stop) => {
      const x = stopX(stop);
      return svg`
        ${onFloor(x + 4, PLAN.pallet[0] - 2, 0, svg`
          <rect width=${PITCH - 8} height=${PLAN.pallet[1] - PLAN.pallet[0] + 4} fill="rgb(229 83 75 / 0.2)"
            stroke="#e5534b" stroke-width="2" stroke-dasharray="6 4"/>
          <text x="2" y=${PLAN.pallet[1] - PLAN.pallet[0] + 17} font-size="11" font-weight="700" fill="#a12626">${LINE_COPY.aside}</text>`)}
        ${block(x + 10, PLAN.pallet[0] + 4, 0, PITCH - 20, PLAN.pallet[1] - PLAN.pallet[0] - 8, PLAN.palletTop, WOOD)}`;
    })}
    ${block(done + 60, PLAN.bin[0], 0, PITCH - 68, PLAN.bin[1] - PLAN.bin[0], 22, "#6b7385", "bin")}
    ${onFloor(done + 60, PLAN.bin[1] + 4, 0, svg`
      <text y="11" font-size="11" font-weight="700" fill=${DARK}>${LINE_COPY.scrap}${hidden.scrap > 0 ? ` +${hidden.scrap}` : ""}</text>`)}
    ${hidden.shipped > 0
      ? onFloor(done + 8, PLAN.rack[1] + 6, 0, svg`
          <text y="11" font-size="11" font-weight="700" fill=${DARK}>${LINE_COPY.moreShipped(hidden.shipped)}</text>`)
      : nothing}`;
}

/** A crate: a box of cardboard drawn in the floor's angle, with its issue's number on its front. */
function crate(spot, box) {
  const { job, stop, lane, working, rework } = spot.place;
  const faces = crateFaces(spot.size);
  const [a, b, c, d] = faces.label.matrix;
  const classes = [
    "crate",
    `lane-${lane}`,
    `stage-${job.stage}`,
    working ? "working" : "",
    rework ? "rework" : "",
    job.conflicts ? "conflicts" : "",
  ].join(" ");
  const units = (value) => `calc(${value.toFixed(1)} * var(--u))`;
  return html`<li
    class=${classes}
    ${vars({
      "--x": units(box.left),
      "--y": units(box.top),
      "--z": String(box.order),
      "--crate-w": units(box.width),
      "--crate-h": units(box.height),
    })}
  >
    <a href="#${job.issue}" aria-label=${said(job, stop, LINE_COPY)}>
      <span class="box" aria-hidden="true">
        <svg viewBox="0 0 ${faces.width} ${faces.height}" focusable="false">
          <polygon class="top" points=${faces.top}/>
          <polygon class="front" points=${faces.front}/>
          <polygon class="side" points=${faces.side}/>
          <polygon class="tape" points=${faces.tape}/>
          <text
            transform="matrix(${a} ${b} ${c} ${d} ${faces.label.x} ${faces.label.y})"
            text-anchor="middle"
            font-size=${Math.max(7, spot.size * 0.34).toFixed(1)}
          >${job.issue}</text>
        </svg>
      </span>
      ${job.round > 1 && lane === "belt"
        ? html`<span class="stamp" aria-hidden="true">${LINE_COPY.round(job.round, job.roundLimit)}</span>`
        : nothing}
      ${ASKING.includes(job.stage)
        ? html`<span class="bubble" aria-hidden="true">${job.stage === "needs-human" ? "!" : "?"}</span>`
        : nothing}
      <span class="tip" aria-hidden="true">#${job.issue} ${job.title}</span>
    </a>
  </li>`;
}

/** The crew's faces, over their bodies in the drawing. */
function faces(context) {
  const [left, top] = context.box;
  return STOPS.flatMap((stop) =>
    (CREW[stop] ?? []).map(({ id, at, size = FACE }) => {
      const [a, b] = project(stopX(stop) + at, PLAN.walkway, BODY * (size / FACE));
      const { mood } = context.moods[id];
      return html`<span
        class="iso-worker face ${mood}"
        title=${MOOD_WORDS[mood]}
        ${vars({
          "--wx": `calc(${(a - size / 2 - left).toFixed(1)} * var(--u))`,
          "--wy": `calc(${(b - size * 0.9 - top).toFixed(1)} * var(--u))`,
          "--ws": `calc(${size} * var(--u))`,
        })}
        >${unsafeHTML(faceSvg(id, mood, { hat: context.hat }))}</span
      >`;
    }),
  );
}

function stopsNow(placed) {
  return Object.fromEntries(
    STOPS.map((stop) => {
      const here = placed.filter((place) => place.stop === stop);
      return [stop, { working: here.some((place) => place.working), aside: here.some((place) => place.lane === "aside") }];
    }),
  );
}

const theme = {
  copy: { ...LINE_COPY, name: "Assembly line, isometric", floor: "The factory floor, seen from above. Scroll sideways on a narrow screen." },
  say: sayFrom(SAYS),
};

export const tray = LINE_COPY.tray;

export function update(host, { jobs, now, look }) {
  const { placed: unordered, hidden } = placeJobs(jobs);
  // In a fixed order, so no crate's element is moved, which would stop it gliding.
  const placed = unordered.toSorted((a, b) => a.job.issue - b.job.issue);
  const box = viewBox();
  const context = {
    box,
    hat: look?.hat,
    lamp: lamps(jobs),
    moods: crewMoods(jobs, now),
    gate: gateVerdict(jobs),
    served: jobs.some((job) => job.stage === "merged" && job.served),
    rework: placed.some((place) => place.rework),
    at: stopsNow(placed),
  };
  const spots = new Map(crateSpots(placed).map((spot) => [spot.place.job.issue, spot]));
  const running = placed.some((place) => place.working);
  render(
    html`<section class="scene iso ${running ? "running" : "still"}" aria-label=${theme.copy.name}>
      ${stats(jobs, now, theme.copy)}
      <div class="floor-scroll" role="region" aria-label=${theme.copy.floor} tabindex="0">
        <div class="iso-floor" ${vars({ "--u": `calc(100cqw / ${box[2]})`, "--ratio": `${box[2]} / ${box[3]}` })}>
          <svg class="iso-art" viewBox=${box.join(" ")} aria-hidden="true" focusable="false">
            ${ground(context, hidden)}
            ${STOPS.map((stop) => station(stop, context))}
          </svg>
          <div class="iso-crew" aria-hidden="true">${faces(context)}</div>
          <ol class="crates" aria-label=${theme.copy.crates}>
            ${repeat(
              placed,
              (place) => place.job.issue,
              (place) => {
                const spot = spots.get(place.job.issue);
                return crate(spot, crateBox(spot, box));
              },
            )}
          </ol>
        </div>
      </div>
      ${ticker(jobs, theme)}
    </section>`,
    host,
  );
}
