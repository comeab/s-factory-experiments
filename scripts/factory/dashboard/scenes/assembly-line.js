// The assembly line: a factory floor with a machine and a worker at each stop, andon lamps that turn
// red when a job needs the developer, and a shift log of the latest moves.
import { floor, nothing, svg } from "./floor.js";

const STEEL = "#8a94a6";
const DARK = "#3b4252";
const YELLOW = "#f2c230";
const ORANGE = "#e8590c";
const BLUE = "#2856a8";
const WOOD = "#c08a4e";
const LINE = { stroke: DARK, width: 1.5 };

const box = (x, y, w, h, fill, more = "") =>
  svg`<rect x=${x} y=${y} width=${w} height=${h} fill=${fill} stroke=${LINE.stroke} stroke-width=${LINE.width} class=${more}/>`;
const wheel = (cx, cy, r = 10) =>
  svg`<circle cx=${cx} cy=${cy} r=${r} fill=${DARK}/><circle cx=${cx} cy=${cy} r=${r / 2.5} fill=${STEEL}/>`;

const VERDICT_LIGHT = { PASS: "#3fb950", FAIL: "#e5534b" };

const ART = {
  intake: () => svg`
    ${box(8, 18, 80, 126, "#6b7385")}
    <rect x="14" y="84" width="68" height="60" fill="#2b303a"/>
    ${[0, 1, 2, 3, 4, 5, 6].map((n) => svg`<rect x="14" y=${24 + n * 8.5} width="68" height="6" fill="#aab2bf"/>`)}
    <path d="M30 8h36l-18 8z" fill=${YELLOW} stroke=${DARK} stroke-width="1.5"/>
    ${box(112, 92, 24, 32, WOOD)}
    <rect x="116" y="98" width="16" height="22" fill="#fff"/>
    <path d="M119 104h10M119 109h10M119 114h6" stroke=${DARK} stroke-width="1.2"/>`,
  plan: () => svg`
    <path d="M70 110l-8 34M138 104l6 40" stroke=${DARK} stroke-width="4"/>
    <path d="M58 62l90-14v58l-90 6z" fill=${BLUE} stroke=${DARK} stroke-width="1.5"/>
    <path d="M66 74l76-11M66 86l76-10M66 98l76-9M86 59v50M110 55v52M132 52v51" stroke="#9ec1f5" stroke-width="0.8"/>
    <circle cx="104" cy="82" r="11" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="3 2"/>
    <path d="M146 48l-14-34" stroke=${DARK} stroke-width="3"/>
    <path d="M120 14h24l-6 12h-12z" fill=${YELLOW} stroke=${DARK} stroke-width="1.5"/>`,
  build: () => svg`
    ${box(110, 122, 38, 22, YELLOW)}
    <g class="arm">
      <path d="M129 120L98 56" stroke=${DARK} stroke-width="15" stroke-linecap="round"/>
      <path d="M129 120L98 56" stroke=${YELLOW} stroke-width="11" stroke-linecap="round"/>
      <circle cx="129" cy="120" r="8" fill=${DARK}/>
      <path d="M98 56L72 104" stroke=${DARK} stroke-width="12" stroke-linecap="round"/>
      <path d="M98 56L72 104" stroke=${YELLOW} stroke-width="8" stroke-linecap="round"/>
      <circle cx="98" cy="56" r="7" fill=${DARK}/>
      ${box(64, 102, 14, 20, STEEL)}
      <path d="M71 122v8" stroke=${DARK} stroke-width="3"/>
    </g>
    <g class="sparks">
      <path d="M71 136l-12-8M71 136l12-9M71 136l-15 2M71 136l15 3M71 136l-6-14M71 136l7-14" stroke=${ORANGE} stroke-width="2" stroke-linecap="round"/>
      <circle cx="71" cy="136" r="4" fill=${YELLOW}/>
    </g>`,
  gate: ({ gate }) => svg`
    ${box(20, 30, 14, 114, STEEL)}
    ${box(122, 30, 14, 114, STEEL)}
    ${box(16, 14, 124, 20, DARK)}
    <path d="M24 24h108" stroke=${YELLOW} stroke-width="4" stroke-dasharray="8 6"/>
    <circle cx="78" cy="24" r="7" fill=${VERDICT_LIGHT[gate] ?? YELLOW} stroke="#fff" stroke-width="1.5" class="verdict"/>
    <rect x="34" y="34" width="88" height="110" fill="#7cc4ff" opacity="0.14" class="beam"/>
    <rect x="34" y="36" width="88" height="3" fill="#7cc4ff" class="scanline"/>`,
  review: () => svg`
    ${box(2, 98, 152, 10, WOOD)}
    <path d="M12 108v36M144 108v36" stroke=${DARK} stroke-width="4"/>
    ${[22, 60, 98, 136].map(
      (x) => svg`<g class="stamp"><rect x=${x - 7} y="88" width="14" height="10" fill=${ORANGE} stroke=${DARK}/><circle cx=${x} cy="84" r="4" fill=${DARK}/></g>`,
    )}`,
  verify: () => svg`
    ${box(68, 94, 84, 10, WOOD)}
    <path d="M76 104v40M146 104v40" stroke=${DARK} stroke-width="4"/>
    ${box(82, 50, 44, 44, "#fff")}
    <path d="M88 60l3 3 5-6M88 72l3 3 5-6M88 84l3 3 5-6M101 61h20M101 73h20M101 85h14" stroke=${DARK} stroke-width="1.6" fill="none"/>
    <g class="lens">
      <circle cx="132" cy="68" r="12" fill="#cfe8ff" fill-opacity="0.6" stroke=${DARK} stroke-width="4"/>
      <path d="M140 77l10 11" stroke=${DARK} stroke-width="5" stroke-linecap="round"/>
    </g>`,
  "hand-over": () => svg`
    <path d="M12 8h44l-6 10H18z" fill=${YELLOW} stroke=${DARK} stroke-width="1.5"/>
    <path d="M60 94V56h44l8 38" fill="none" stroke=${DARK} stroke-width="4"/>
    ${box(54, 94, 62, 32, ORANGE)}
    ${box(116, 34, 7, 110, DARK)}
    <rect x="122" y="134" width="32" height="5" fill=${DARK}/>
    ${wheel(70, 132)}${wheel(104, 132)}`,
  merged: ({ served }) => svg`
    ${box(4, 40, 108, 90, "#e9ecef")}
    <text x="58" y="92" text-anchor="middle" class="stencil" font-size="22" fill=${DARK}>MAIN</text>
    <path d="M112 64h22l16 26v40h-38z" fill=${BLUE} stroke=${DARK} stroke-width="1.5"/>
    <path d="M118 70h14l10 18h-24z" fill="#cfe8ff" stroke=${DARK}/>
    ${wheel(28, 132)}${wheel(84, 132)}${wheel(132, 132)}
    ${served
      ? svg`<g class="served"><rect x="10" y="10" width="96" height="20" rx="3" fill="#3fb950" stroke=${DARK}/><text x="58" y="25" text-anchor="middle" font-size="11" fill="#fff" class="stencil">ON TEST ENV</text></g>`
      : nothing}`,
  test: () => svg`
    <circle cx="100" cy="84" r="44" fill="none" stroke=${DARK} stroke-width="14"/>
    <circle cx="100" cy="84" r="44" fill="none" stroke="#fff" stroke-width="1.5" stroke-dasharray="6 6"/>
    <g class="car">
      <rect x="90" y="34" width="20" height="12" rx="3" fill=${ORANGE} stroke=${DARK}/>
      <circle cx="94" cy="47" r="3" fill=${DARK}/><circle cx="106" cy="47" r="3" fill=${DARK}/>
    </g>
    <path d="M12 104v40" stroke=${DARK} stroke-width="2"/>
    <path d="M12 104h20v14H12z" fill="#fff" stroke=${DARK}/>
    <path d="M12 104h5v7h-5zM22 104h5v7h-5zM17 111h5v7h-5zM27 111h5v7h-5z" fill=${DARK}/>`,
  done: () => svg`
    ${box(4, 66, 6, 78, BLUE)}${box(146, 66, 6, 78, BLUE)}
    ${box(4, 106, 148, 5, ORANGE)}${box(4, 70, 148, 5, ORANGE)}
    ${box(88, 2, 64, 60, "#dfe7f1")}
    <path d="M88 32h64" stroke=${STEEL}/>`,
};

/** Who works at each stop, where in the stop's box, and how large. */
const WORKERS = {
  intake: [{ id: "intake", x: 92, y: 34, size: 54 }],
  plan: [{ id: "planner", x: 2, y: 50, size: 56 }],
  build: [{ id: "builder", x: 2, y: 46, size: 56 }],
  gate: [{ id: "gate", x: 54, y: 66, size: 48 }],
  review: [
    { id: "code", x: 3, y: 52, size: 38 },
    { id: "architecture", x: 41, y: 52, size: 38 },
    { id: "security", x: 79, y: 52, size: 38 },
    { id: "interface", x: 117, y: 52, size: 38 },
  ],
  verify: [{ id: "verifier", x: 4, y: 50, size: 56 }],
  "hand-over": [{ id: "courier", x: 64, y: 50, size: 44 }],
  test: [{ id: "tester", x: 0, y: 26, size: 48 }],
  done: [{ id: "analyst", x: 96, y: 28, size: 50 }],
};

const copy = {
  name: "Assembly line",
  floor: "The factory floor, from receiving to the warehouse. Scroll sideways to see all of it.",
  crates: "Jobs on the floor",
  stops: {
    intake: "Receiving",
    plan: "Drawing office",
    build: "Welding",
    gate: "Scanner",
    review: "QC bench",
    verify: "Final check",
    "hand-over": "Shipping dock",
    merged: "Truck to main",
    test: "Test track",
    done: "Warehouse",
  },
  stats: {
    running: "On the line",
    asking: "Andon calls",
    toReview: "At the dock",
    shipped: "Shipped, 24 h",
    tokens: "Power used (tokens)",
  },
  round: (round, limit) => `R${round}/${limit}`,
  rework: "◀ Rework",
  aside: "Andon: needs you",
  scrap: "Scrap",
  moreShipped: (count) => `+${count} more shipped`,
  log: "Shift log",
  quiet: "The floor is quiet. Label an issue and type /factory run to start a shift.",
  tray: {
    title: "Andon board: needs you",
    calm: "No andon calls. The line runs by itself.",
  },
};

const SAYS = {
  intake: (n) => `#${n} arrives at Receiving.`,
  plan: (n) => `Drawing office takes #${n}.`,
  build: (n, round, limit) =>
    round > 1 ? `#${n} sent back for rework, round ${round} of ${limit}.` : `#${n} on the welding line.`,
  gate: (n) => `#${n} goes through the scanner.`,
  review: (n) => `QC bench inspects #${n}.`,
  verify: (n) => `Final check on #${n}.`,
  "hand-over": (n) => `#${n} packed at the shipping dock.`,
  "handed-over": (n) => `#${n} waits at the dock for a human inspector.`,
  "needs-info": (n) => `Andon! #${n} has a question for you.`,
  "needs-human": (n) => `Andon! #${n} is stopped and needs you.`,
  merged: (n) => `#${n} loaded on the truck to main.`,
  test: (n) => `#${n} out on the test track.`,
  analysis: (n) => `The office looks back at #${n}.`,
  delivered: (n) => `#${n} shipped.`,
  dropped: (n) => `#${n} scrapped.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) =>
    ART[stop]({
      ...context,
      served: context.jobs.some((job) => job.stage === "merged" && job.served),
    }),
  say: ({ issue, stage, round, roundLimit }) =>
    (SAYS[stage] ?? ((n) => `#${n}: ${stage}.`))(issue, round, roundLimit),
});
