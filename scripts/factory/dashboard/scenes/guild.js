// The medieval guild: each job a petition on a scroll, drafted, forged, assayed, judged by the
// masters' council and sealed in wax before it goes out as a royal decree. The guild wears hoods;
// a scroll that needs the developer awaits "thy word".
import { path, rect, round, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const INK = "#2b1d12";
const STONE = "#8d8577";
const STONE_DARK = "#6b6357";
const OAK = "#7a4b2a";
const OAK_LIGHT = "#9c6a3f";
const PARCHMENT = "#efe0b9";
const GOLD = "#c9a23a";
const WAX = "#9b1c1c";
const IRON = "#3f3f46";
const BANNER = "#1e3a6e";

const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
const roman = (n) => ROMAN[n] ?? String(n);

/** A stone floor of flags under the stop. */
const flags = svg`${path("M0 130h156M30 130v14M78 130v14M120 130v14", "none", STONE_DARK, 1.5)}`;

/** A scroll, rolled at both ends. */
const scroll = (x, y, w, h) => svg`
  ${rect(x, y, w, h, PARCHMENT, INK, 1.5)}
  ${round(x, y + h / 2, h / 2 + 1, "#e1cb92", INK, 1.5)}${round(x + w, y + h / 2, h / 2 + 1, "#e1cb92", INK, 1.5)}`;

/** A pennant banner on a pole, in the guild's own arms. */
const banner = (x, y, colour = BANNER) => svg`
  ${path(`M${x} ${y}v${144 - y}`, "none", INK, 2.5)}
  ${path(`M${x} ${y + 4}h26v30l-13 -8l-13 8z`, colour, INK, 1.5)}
  ${path(`M${x + 4} ${y + 16}l9 -6l9 6`, "none", GOLD, 2.5)}`;

const SHIELD = { PASS: GOLD, FAIL: WAX };

const ART = {
  intake: () => svg`
    ${flags}
    ${path("M104 144l8-62h8l8 62", OAK, INK, 1.5)}
    ${path("M84 86l52-14l4 14l-52 14z", OAK_LIGHT, INK, 1.5)}
    ${path("M92 86l38-10l2 6l-38 10z", PARCHMENT, INK, 1)}
    ${path("M126 76q14-26 24-34q-6 14-20 38z", "#f4f1ea", INK, 1)}`,
  plan: () => svg`
    ${flags}
    ${path("M70 144l6-50M146 144l-6-50", "none", INK, 3)}
    ${path("M64 96l84-18v12l-84 18z", OAK_LIGHT, INK, 1.5)}
    ${path("M74 92l64-14v6l-64 14z", PARCHMENT, INK, 1)}
    ${path("M96 70l10 18M106 70l-4 20", "none", IRON, 2)}
    ${round(101, 68, 3, IRON)}
    ${path("M84 88q20-16 46-12", "none", "#7a5a3a", 1)}`,
  build: () => svg`
    ${path("M96 144V70h56v74z", STONE, INK, 2)}
    ${path("M96 70l10-18h36l10 18z", STONE_DARK, INK, 2)}
    ${path("M108 52V20h12v32", STONE_DARK, INK, 2)}
    ${path("M104 90h40v30h-40z", "#2a160b", INK, 1.5)}
    <g class="flames">
      ${path("M106 120q8-22 16-6q6-18 16 6z", "#ff7a1a")}
      ${path("M114 120q4-10 8-2q4-8 8 2z", "#ffd23f")}
    </g>
    ${path("M56 120h34l-6 8h-22z", IRON, INK, 1.5)}
    ${rect(66, 128, 14, 16, IRON, INK, 1.5)}
    <g class="hammer">${path("M72 112l14-26", "none", OAK, 3)}${rect(78, 80, 16, 8, IRON, INK, 1)}</g>`,
  gate: ({ gate }) => svg`
    ${flags}
    ${rect(76, 104, 64, 26, OAK, INK, 1.5)}
    ${path("M84 104q4-16 12-16h24q8 0 12 16z", STONE_DARK, INK, 1.5)}
    ${rect(96, 92, 24, 8, GOLD, INK, 1)}
    ${path(`M108 30h22v18q0 16-11 22q-11-6-11-22z`, SHIELD[gate] ?? STONE, INK, 2)}
    ${path("M114 46l4 6l8-12", "none", gate === "PASS" ? INK : "none", 2.5)}`,
  review: () => svg`
    ${rect(0, 100, 156, 10, OAK_LIGHT, INK, 1.5)}
    ${path("M10 110v34M146 110v34", "none", OAK, 5)}
    ${[22, 60, 98, 136].map((x) => svg`${path(`M${x + 10} 100v-10h4v10`, GOLD, INK, 1)}${path(`M${x + 9} 90q3-6 6 0`, GOLD, INK, 1)}`)}
    ${rect(56, 92, 44, 8, PARCHMENT, INK, 1)}`,
  verify: () => svg`
    ${flags}
    ${rect(72, 108, 76, 8, OAK_LIGHT, INK, 1.5)}
    ${path("M78 116v28M142 116v28", "none", OAK, 4)}
    ${rect(128, 84, 10, 24, "#f4ecd5", INK, 1)}
    <g class="candle">${path("M133 84q-5-8 0-14q5 6 0 14z", "#ffb347")}</g>
    ${round(98, 104, 9, WAX, INK, 1.5)}
    <g class="seal">${path("M92 54h12v26h-12z", OAK, INK, 1.5)}${path("M88 80h20v8H88z", GOLD, INK, 1.5)}</g>`,
  "hand-over": () => svg`
    ${flags}
    ${path("M112 144V28", "none", OAK, 5)}
    ${path("M76 40h54l8 8l-8 8H76z", OAK_LIGHT, INK, 1.5)}
    ${words(104, 52, "TO COURT", 9, INK)}
    ${path("M120 68h-30l-8 8l8 8h30z", OAK_LIGHT, INK, 1.5)}
    ${words(102, 80, "MARKET", 8, INK)}`,
  merged: ({ served }) => svg`
    ${path("M24 144V58h108v86z", STONE, INK, 2)}
    ${path("M24 58v-12h12v6h12v-6h12v6h12v-6h12v6h12v-6h12v6h12v-6h12v12", STONE, INK, 2)}
    ${path("M60 144V104q18-26 36 0v40z", "#2a160b", INK, 2)}
    ${path("M64 112h28M64 122h28M64 132h28M70 104v40M78 98v46M86 104v40", "none", IRON, 1.5)}
    ${banner(30, 10, WAX)}
    ${banner(124, 10)}
    ${served ? words(78, 84, "Proclaimed", 11, PARCHMENT) : nothing}`,
  test: () => svg`
    ${flags}
    ${path("M64 64h88l-8 18H72z", "#f4ecd5", INK, 1.5)}
    ${[0, 1, 2, 3].map((n) => path(`M${72 + n * 20} 64h10l-2 18h-10z`, WAX, "none"))}
    ${path("M70 82v62M146 82v62", "none", OAK, 4)}
    ${rect(66, 110, 84, 10, OAK_LIGHT, INK, 1.5)}
    ${round(84, 104, 6, "#d97706", INK, 1)}${round(98, 104, 6, "#65a30d", INK, 1)}${scroll(116, 100, 20, 8)}`,
  done: () => svg`
    ${flags}
    ${path("M30 144l6-40h16l6 40", OAK, INK, 1.5)}
    ${path("M6 100q18-10 38 0q20-10 38 0v-26q-20-10-38 0q-20-10-38 0z", PARCHMENT, INK, 1.5)}
    ${path("M44 74v26", "none", INK, 1)}
    ${path("M12 82h26M12 88h22M50 82h26M50 88h20", "none", "#7a5a3a", 1.2)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 10, y: 44, size: 56 }],
  plan: [{ id: "planner", x: 4, y: 44, size: 54 }],
  build: [{ id: "builder", x: 2, y: 50, size: 54 }],
  gate: [{ id: "gate", x: 10, y: 52, size: 52 }],
  review: [
    { id: "code", x: 3, y: 50, size: 38 },
    { id: "architecture", x: 41, y: 50, size: 38 },
    { id: "security", x: 79, y: 50, size: 38 },
    { id: "interface", x: 117, y: 50, size: 38 },
  ],
  verify: [{ id: "verifier", x: 6, y: 48, size: 54 }],
  "hand-over": [{ id: "courier", x: 8, y: 46, size: 56 }],
  test: [{ id: "tester", x: 2, y: 52, size: 52 }],
  done: [{ id: "analyst", x: 90, y: 40, size: 54 }],
};

const copy = {
  name: "Medieval guild",
  floor: "The guild hall, from the petition to the chronicle. Scroll sideways to see all of it.",
  crates: "Scrolls",
  stops: {
    intake: "Petition",
    plan: "Drafting table",
    build: "Forge",
    gate: "Assay",
    review: "Masters' council",
    verify: "Seal",
    "hand-over": "Courier",
    merged: "Royal decree",
    test: "Market",
    done: "Chronicle",
  },
  stats: {
    running: "At work",
    asking: "Awaiting thy word",
    toReview: "Awaiting the court",
    shipped: "Chronicled, 24 h",
    tokens: "Candles burned (tokens)",
  },
  round: (round) => `Trial ${roman(round)}`,
  rework: "◀ Back to the forge",
  aside: "Thy counsel is sought",
  scrap: "Cast into the fire",
  moreShipped: (count) => `+${count} more chronicled`,
  log: "The chronicle",
  quiet: "The hall is empty. Label an issue to bring a petition.",
  tray: { title: "Thy counsel is sought", calm: "The realm is at peace." },
};

const SAYS = {
  intake: (n) => `A petition, #${n}, is brought before the guild.`,
  plan: (n) => `The draughtsman draws up #${n}.`,
  build: (n, round) => (round > 1 ? `#${n} returns to the forge, trial ${roman(round)}.` : `The smith forges #${n}.`),
  gate: (n) => `#${n} is assayed.`,
  review: (n) => `The masters' council weighs #${n}.`,
  verify: (n) => `#${n} is sealed in wax.`,
  "hand-over": (n) => `A courier rides out with #${n}.`,
  "handed-over": (n) => `#${n} awaits the court's pleasure.`,
  "needs-info": (n) => `Hear ye: #${n} seeks thy counsel.`,
  "needs-human": (n) => `Hear ye: #${n} awaits thy word.`,
  "needs-design": (n) => `Hear ye: #${n}'s plans await thy seal.`,
  merged: (n) => `By royal decree, #${n} is law.`,
  test: (n) => `#${n} is tried at the market.`,
  analysis: (n) => `The scribe writes #${n} into the chronicle.`,
  delivered: (n) => `#${n} is chronicled.`,
  dropped: (n) => `#${n} is cast into the fire.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
