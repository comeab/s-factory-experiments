// The restaurant kitchen: each job an order ticket that goes from the printer to the stove, the
// tasting, the pass and the dining room. The brigade wears toques; a ticket that needs the developer
// is called out to "Chef!".
import { path, rect, round, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const STEEL = "#c9ced6";
const STEEL_DARK = "#8a929e";
const DARK = "#2b2f36";
const COPPER = "#c46b3c";
const WOOD = "#b07a4a";
const CLOTH = "#f7f3ea";
const GOLD = "#d4a72c";
const LINE = DARK;

const counter = (y = 98) => svg`
  ${rect(0, y, 156, 10, STEEL, LINE)}
  ${path(`M10 ${y + 10}v${144 - y - 10}M146 ${y + 10}v${144 - y - 10}`, "none", STEEL_DARK, 4)}`;

const NEEDLE = { PASS: 55, FAIL: -55 };

const ART = {
  intake: () => svg`
    ${path("M96 92l-6 52M128 92l6 52", "none", STEEL_DARK, 4)}
    ${rect(84, 62, 56, 30, DARK, LINE)}
    ${rect(94, 34, 36, 32, "#fff", LINE, 1)}
    ${path("M100 42h24M100 49h20M100 56h22", "none", "#9aa0a8", 1.5)}
    ${round(132, 72, 3, "#3fb950")}
    ${words(112, 86, "ORDERS", 9, "#fff")}`,
  plan: () => svg`
    ${counter()}
    ${rect(60, 88, 88, 10, WOOD, LINE)}
    ${path("M70 88l10-18 10 18z", "#e8833a", LINE)}
    ${round(104, 80, 8, "#d63b2f", LINE)}
    ${round(126, 82, 7, "#efe3c0", LINE)}
    ${path("M136 84l12-6M136 84l2 2", "none", "#9aa0a8", 3)}
    ${path("M64 70q12 10 24 0z", "#fff", LINE)}`,
  build: () => svg`
    ${rect(44, 100, 112, 44, STEEL_DARK, LINE)}
    ${round(70, 118, 6, DARK)}${round(122, 118, 6, DARK)}
    <g class="flames">
      ${path("M58 100q6-14 12-4q4-12 12 4z", "#ff8a1f")}
      ${path("M110 100q6-14 12-4q4-12 12 4z", "#ff8a1f")}
      ${path("M64 100q4-7 6-2q3-6 6 2z", "#ffd23f")}
      ${path("M116 100q4-7 6-2q3-6 6 2z", "#ffd23f")}
    </g>
    ${path("M50 92h40q0 8-20 8t-20-8z", DARK, LINE)}
    ${path("M90 94h22", "none", DARK, 4)}
    ${rect(104, 64, 36, 30, COPPER, LINE)}
    ${path("M100 68h4M140 68h4", "none", LINE, 3)}
    <g class="steam">
      ${path("M112 58q-4-8 0-14t0-14", "none", "#d6dbe2", 2.5)}
      ${path("M126 58q-4-8 0-14t0-14", "none", "#d6dbe2", 2.5)}
    </g>`,
  gate: ({ gate }) => svg`
    ${counter(116)}
    ${path("M100 92v26", "none", STEEL_DARK, 4)}
    ${path("M84 118h32q-2 8-16 8t-16-8z", "#fff", LINE)}
    ${round(100, 56, 32, "#fff", LINE, 3)}
    ${path("M76 66a26 26 0 0 1 48 0", "none", "#f0b8b0", 6)}
    ${path("M104 31a26 26 0 0 1 20 35", "none", "#a9dcae", 6)}
    <g transform="rotate(${NEEDLE[gate] ?? 0} 100 56)">${path("M100 56V32", "none", "#c0392b", 3)}</g>
    ${round(100, 56, 4, DARK)}
    ${words(100, 80, "°C", 10, DARK)}`,
  review: () => svg`
    ${counter()}
    ${[22, 60, 98, 136].map((x) => svg`${path(`M${x - 14} 96h28q-2 4-14 4t-14-4z`, "#fff", LINE)}${path(`M${x + 8} 88l10-14`, "none", STEEL_DARK, 2.5)}`)}`,
  verify: () => svg`
    ${counter()}
    ${path("M84 0v14M128 0v14", "none", DARK, 2)}
    ${path("M72 14h24l6 14H66zM116 14h24l6 14h-36z", DARK, LINE)}
    <g class="glow">
      ${path("M66 28h36l8 64H58z", "#ffb347", "none")}
      ${path("M110 28h36l8 64h-52z", "#ffb347", "none")}
    </g>
    ${path("M64 94h40q-2 4-20 4t-20-4zM108 94h40q-2 4-20 4t-20-4z", "#fff", LINE)}`,
  "hand-over": () => svg`
    ${counter(110)}
    <g class="bell">
      ${path("M78 106q0-30 30-30t30 30z", GOLD, LINE)}
      ${rect(74, 104, 68, 6, "#a37e1c", LINE)}
      ${rect(104, 66, 8, 10, "#a37e1c", LINE)}
    </g>
    ${words(108, 40, "ORDER UP!", 15, "#c0392b")}`,
  merged: ({ served }) => svg`
    ${path("M20 96h116l10 48H10z", CLOTH, LINE)}
    ${path("M10 144l10-48M146 144l-10-48", "none", "#d8cfbd")}
    ${path("M56 92a22 18 0 0 1 44 0z", STEEL, LINE)}
    ${round(78, 72, 3, STEEL_DARK)}
    ${path("M50 94h56", "none", LINE, 2)}
    ${rect(116, 70, 6, 24, "#f6efd8", LINE, 1)}
    ${path("M119 62q-3 4 0 8q3-4 0-8z", "#ffb347")}
    ${words(78, 30, "MAIN DINING", 13, DARK)}
    ${served ? words(78, 50, "Tasting tonight", 12, "#c0392b") : nothing}`,
  test: () => svg`
    ${path("M30 100h96l6 44H24z", CLOTH, LINE)}
    ${path("M60 96h36q-2 4-18 4t-18-4z", "#fff", LINE)}
    ${path("M124 76l8 20", "none", STEEL_DARK, 3)}
    ${path("M120 72l2 6M124 70l2 6M128 68l2 6", "none", STEEL_DARK, 1.5)}`,
  done: () => svg`
    ${rect(6, 18, 72, 36, STEEL, LINE)}
    ${rect(12, 22, 60, 26, "#b9d7ee", LINE, 1)}
    ${path("M40 6v12M34 6h12", "none", STEEL_DARK, 3)}
    <g class="bubbles">${round(24, 22, 4, "#fff", "#9cc3df")}${round(34, 18, 3, "#fff", "#9cc3df")}${round(56, 20, 5, "#fff", "#9cc3df")}</g>
    ${rect(96, 2, 58, 56, "#fffaf0", LINE)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 10, y: 44, size: 56 }],
  plan: [{ id: "planner", x: 0, y: 42, size: 54 }],
  build: [{ id: "builder", x: 0, y: 46, size: 54 }],
  gate: [{ id: "gate", x: 6, y: 64, size: 46 }],
  review: [
    { id: "code", x: 3, y: 50, size: 38 },
    { id: "architecture", x: 41, y: 50, size: 38 },
    { id: "security", x: 79, y: 50, size: 38 },
    { id: "interface", x: 117, y: 50, size: 38 },
  ],
  verify: [{ id: "verifier", x: 4, y: 40, size: 54 }],
  "hand-over": [{ id: "courier", x: 4, y: 48, size: 54 }],
  test: [{ id: "tester", x: 50, y: 40, size: 54 }],
  done: [{ id: "analyst", x: 102, y: 8, size: 46 }],
};

const copy = {
  name: "Restaurant kitchen",
  floor: "The kitchen, from the order printer to the washing up. Scroll sideways to see all of it.",
  crates: "Order tickets",
  stops: {
    intake: "Order in",
    plan: "Mise en place",
    build: "The stove",
    gate: "Temp check",
    review: "Chef's tasting",
    verify: "The pass",
    "hand-over": "Order up",
    merged: "Dining room",
    test: "The diners",
    done: "Washing up",
  },
  stats: {
    running: "On the stove",
    asking: "Chef!",
    toReview: "Awaiting the guests",
    shipped: "Served, 24 h",
    tokens: "Gas used (tokens)",
  },
  round: (round) => `Refire ${round}`,
  rework: "◀ Refire",
  aside: "Chef! Needs you",
  scrap: "86'd",
  moreShipped: (count) => `+${count} more plates`,
  log: "Tonight's specials",
  quiet: "The kitchen is closed. Label an issue to open the pass.",
  tray: { title: "Chef! Needs you", calm: "Service is smooth. Nothing needs you." },
};

const SAYS = {
  intake: (n) => `Order in! #${n}.`,
  plan: (n) => `Prepping #${n}.`,
  build: (n, round) => (round > 1 ? `Refire #${n}! Round ${round}.` : `Firing #${n}.`),
  gate: (n) => `Temping #${n}.`,
  review: (n) => `Chef tastes #${n}.`,
  verify: (n) => `#${n} at the pass.`,
  "hand-over": (n) => `Order up! #${n}.`,
  "handed-over": (n) => `#${n} waits for the guests' verdict.`,
  "needs-info": (n) => `Chef! #${n} has a question for you.`,
  "needs-human": (n) => `Chef! #${n} is stuck and needs you.`,
  "needs-design": (n) => `Chef! #${n}'s recipe waits for your nod.`,
  merged: (n) => `#${n} served in the main dining room.`,
  test: (n) => `The diners try #${n}.`,
  analysis: (n) => `Debrief on #${n}.`,
  delivered: (n) => `#${n}: compliments to the chef.`,
  dropped: (n) => `#${n} is 86'd.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
