// The post office: each job a parcel posted in the box, sorted, wrapped, franked, cleared by
// customs and sent out in the van. The counter staff wear postal caps; a parcel that needs the
// developer is held at the counter for collection. No real postal service's marks or colours.
import { path, rect, round, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const INK = "#2a2420";
const RED = "#b3261e";
const KRAFT = "#c99a5b";
const KRAFT_DARK = "#9c7340";
const WOOD = "#8a5a35";
const WOOD_LIGHT = "#b07c4f";
const PAPER = "#f6efdc";
const BRASS = "#c9a23a";
const STRING = "#efe2bf";

const counter = (y = 100) => svg`
  ${rect(0, y, 156, 8, WOOD_LIGHT, INK)}
  ${rect(4, y + 8, 148, 144 - y - 8, WOOD, INK)}
  ${path(`M40 ${y + 14}v${144 - y - 20}M116 ${y + 14}v${144 - y - 20}`, "none", "#6e4529", 2)}`;

/** A small parcel, tied with string. */
const parcel = (x, y, w, h) => svg`
  ${rect(x, y, w, h, KRAFT, INK)}
  ${path(`M${x + w / 2} ${y}v${h}M${x} ${y + h / 2}h${w}`, "none", STRING, 2)}`;

/** A letter, face up. */
const letter = (x, y, w = 22, h = 14, tilt = 0) => svg`
  <g transform="rotate(${tilt} ${x + w / 2} ${y + h / 2})">
    ${rect(x, y, w, h, PAPER, INK, 1)}
    ${rect(x + w - 7, y + 2, 5, 6, RED, "none")}
    ${path(`M${x + 4} ${y + 9}h${w - 14}M${x + 4} ${y + 12}h${w - 12}`, "none", "#8c8273", 1)}
  </g>`;

const ARM = { PASS: -18, FAIL: 18 };

const ART = {
  intake: () => svg`
    ${path("M86 144V58q0-22 26-22t26 22v86z", RED, INK, 2)}
    ${path("M82 58q0-28 30-28t30 28z", "#8f1d17", INK, 2)}
    ${rect(96, 66, 32, 6, INK)}
    ${rect(98, 84, 28, 20, PAPER, INK, 1)}
    ${words(112, 93, "LAST", 7, INK)}${words(112, 101, "POST 5:30", 6, INK)}
    ${rect(82, 136, 60, 8, "#6c140f", INK)}
    <g class="letters">${letter(100, 46, 18, 11, -12)}</g>`,
  plan: () => svg`
    ${counter(112)}
    ${rect(66, 18, 88, 94, WOOD, INK)}
    ${[0, 1, 2, 3].map((row) =>
      [0, 1, 2].map(
        (col) => svg`${rect(70 + col * 28, 22 + row * 22, 24, 18, "#5a3a22", INK, 1)}${
          (row + col) % 2 ? letter(72 + col * 28, 28 + row * 22, 18, 10) : nothing
        }`,
      ),
    )}`,
  build: () => svg`
    ${counter(104)}
    ${parcel(70, 70, 46, 34)}
    <g class="tape">${round(132, 94, 10, "#d9c7a0", INK)}${round(132, 94, 4, WOOD_LIGHT, INK, 1)}</g>
    ${path("M120 104q8-10 4-18", "none", STRING, 2)}
    ${path("M140 70l10-22M142 74l12-18", "none", "#8c8273", 2.5)}`,
  gate: ({ gate }) => svg`
    ${counter(110)}
    ${rect(70, 74, 70, 36, "#4b5563", INK)}
    ${rect(76, 80, 26, 14, "#c8e6c9", INK, 1)}
    ${words(89, 91, "0.65", 9, INK)}
    <g class="franker" transform="rotate(${ARM[gate] ?? 0} 122 72)">
      ${rect(116, 36, 12, 36, "#6b7280", INK)}
      ${rect(110, 30, 24, 10, INK)}
    </g>
    ${round(88, 56, 14, "none", RED, 2.5)}
    ${path("M70 52q6-4 12 0t12 0t12 0", "none", RED, 2)}
    ${path("M70 60q6-4 12 0t12 0t12 0", "none", RED, 2)}`,
  review: () => svg`
    ${counter(102)}
    ${[22, 60, 98, 136].map((x) => svg`${rect(x - 12, 94, 24, 8, PAPER, INK, 1)}`)}
    ${path("M64 90l8-8", "none", BRASS, 3)}${round(76, 78, 7, "#dbeafe", BRASS, 2.5)}
    ${words(78, 20, "CUSTOMS", 13, INK)}`,
  verify: () => svg`
    ${counter(106)}
    ${path("M108 106V60", "none", BRASS, 4)}
    ${path("M76 60h64", "none", BRASS, 3)}
    ${round(108, 56, 5, BRASS, INK)}
    ${path("M76 60l-8 22h16zM140 60l-8 22h16z", "none", INK, 1)}
    ${path("M64 82h24q-2 6-12 6t-12-6zM128 82h24q-2 6-12 6t-12-6z", BRASS, INK)}
    ${parcel(66, 68, 20, 14)}
    ${rect(134, 76, 12, 6, "#6b7280", INK, 1)}${rect(136, 70, 8, 6, "#6b7280", INK, 1)}`,
  "hand-over": () => svg`
    ${path("M76 144q-6-44 8-62l8 6 8-6q14 18 8 62z", "#8d8a7a", INK, 2)}
    ${path("M110 144q-4-36 8-52l6 4 6-4q12 16 8 52z", "#a29f8d", INK, 2)}
    ${path("M82 84q10-8 20 0M114 94q8-6 16 0", "none", INK, 2)}
    ${words(92, 124, "MAIL", 9, PAPER)}
    ${words(124, 128, "MAIL", 8, PAPER)}`,
  merged: ({ served }) => svg`
    <g class="van">
      ${path("M8 132V82q0-8 8-8h78v58zM94 92h30l20 22v18H94z", "#e8e2d0", INK, 2)}
      ${path("M100 98h22l14 16h-36z", "#bcd7e8", INK, 1.5)}
      ${rect(8, 104, 136, 6, RED)}
      ${round(36, 134, 10, INK)}${round(36, 134, 4, "#9ca3af")}
      ${round(118, 134, 10, INK)}${round(118, 134, 4, "#9ca3af")}
      ${words(50, 96, "PARCELS", 12, RED)}
    </g>
    ${served ? words(78, 40, "Out for delivery", 12, RED) : nothing}`,
  test: () => svg`
    ${rect(60, 8, 70, 136, "#2f5d50", INK, 2)}
    ${rect(68, 18, 54, 40, "#3b7262", INK, 1)}${rect(68, 66, 54, 64, "#3b7262", INK, 1)}
    ${rect(82, 72, 26, 6, BRASS, INK, 1)}
    ${round(118, 92, 3.5, BRASS, INK, 1)}
    ${words(95, 52, "12", 14, BRASS)}
    ${rect(52, 138, 86, 6, "#7c6a4f", INK, 1)}
    <g class="letters">${letter(84, 80, 22, 12, 8)}</g>`,
  done: () => svg`
    ${rect(8, 30, 64, 84, "#a8794a", INK, 2)}
    ${rect(22, 24, 36, 10, "#6b7280", INK)}
    ${rect(14, 38, 52, 70, PAPER, INK, 1)}
    ${path("M20 50h40M20 60h40M20 70h30", "none", "#8c8273", 1.5)}
    ${path("M22 94q6-12 10 0t8-4q4-6 10 2t10-6", "none", "#1f3a8a", 2)}
    ${words(40, 104, "Signed", 8, INK)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 8, y: 44, size: 56 }],
  plan: [{ id: "planner", x: 4, y: 44, size: 54 }],
  build: [{ id: "builder", x: 6, y: 46, size: 54 }],
  gate: [{ id: "gate", x: 6, y: 52, size: 52 }],
  review: [
    { id: "code", x: 3, y: 50, size: 38 },
    { id: "architecture", x: 41, y: 50, size: 38 },
    { id: "security", x: 79, y: 50, size: 38 },
    { id: "interface", x: 117, y: 50, size: 38 },
  ],
  verify: [{ id: "verifier", x: 6, y: 48, size: 54 }],
  "hand-over": [{ id: "courier", x: 6, y: 46, size: 56 }],
  test: [{ id: "tester", x: 4, y: 50, size: 52 }],
  done: [{ id: "analyst", x: 86, y: 40, size: 54 }],
};

const copy = {
  name: "Post office",
  floor: "The post office, from the post box to the signature. Scroll sideways to see all of it.",
  crates: "Parcels",
  stops: {
    intake: "Post box",
    plan: "Sorting",
    build: "Parcel bench",
    gate: "Franking",
    review: "Customs",
    verify: "Inspection",
    "hand-over": "Dispatch",
    merged: "Mail van",
    test: "Doorstep",
    done: "Signed for",
  },
  stats: {
    running: "In the post",
    asking: "Held for you",
    toReview: "At dispatch",
    shipped: "Delivered, 24 h",
    tokens: "Postage (tokens)",
  },
  round: (round) => (round === 2 ? "2nd attempt" : round === 3 ? "3rd attempt" : `Attempt ${round}`),
  rework: "◀ Return to sorting",
  aside: "Held for you",
  scrap: "Dead letters",
  moreShipped: (count) => `+${count} more delivered`,
  log: "Tracking",
  quiet: "The counter is closed. Label an issue to post one.",
  tray: { title: "Held for you", calm: "Nothing held. The post goes through." },
};

const SAYS = {
  intake: (n) => `#${n} posted.`,
  plan: (n) => `#${n} sorted for its route.`,
  build: (n, round) => (round > 1 ? `#${n} rewrapped after a failed delivery, attempt ${round}.` : `#${n} wrapped at the bench.`),
  gate: (n) => `#${n} weighed and franked.`,
  review: (n) => `#${n} opened by customs.`,
  verify: (n) => `#${n} inspected against its label.`,
  "hand-over": (n) => `#${n} in the sack for dispatch.`,
  "handed-over": (n) => `#${n} awaits a signature at dispatch.`,
  "needs-info": (n) => `#${n} held: the address needs you.`,
  "needs-human": (n) => `#${n} held at the counter for you.`,
  "needs-design": (n) => `#${n} held: its route plan needs your stamp.`,
  merged: (n) => `#${n} loaded on the van.`,
  test: (n) => `#${n} at the doorstep.`,
  analysis: (n) => `Proof of delivery for #${n}.`,
  delivered: (n) => `#${n} delivered and signed for.`,
  dropped: (n) => `#${n} returned to sender.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
