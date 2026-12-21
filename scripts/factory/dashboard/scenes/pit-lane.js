// The pit lane: each job a race car, from scrutineering through the garage, the dyno and a pit stop
// to the grid, lights out, the race and the podium. Rounds are laps; a job that needs the developer
// is flagged.
import { path, rect, round, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const WALL = "#55606e";
const DARK = "#1c1f24";
const WHITE = "#f4f4f4";
const RED = "#e10600";
const AMBER = "#ffb000";
const GREEN = "#2bb24c";

const tyre = (cx, cy, r = 9) => svg`${round(cx, cy, r, DARK)}${round(cx, cy, r * 0.45, "#8a8f98")}`;

/** A car seen from the side, facing right, `w` wide. */
const car = (x, y, colour = RED) => svg`
  ${path(`M${x} ${y + 14}h10l8-10h24l8 10h22l6 6v6h-78z`, colour, DARK, 1.2)}
  ${path(`M${x + 70} ${y + 8}h10v6h-10z`, DARK)}
  ${tyre(x + 14, y + 26, 7)}${tyre(x + 62, y + 26, 7)}`;

const ART = {
  intake: () => svg`
    ${rect(30, 8, 120, 18, DARK)}
    ${words(90, 21, "SCRUTINEERING", 11, WHITE)}
    ${path("M34 26v118M146 26v118", "none", WALL, 4)}
    ${tyre(124, 132, 11)}${tyre(124, 112, 11)}${tyre(124, 92, 11)}`,
  plan: () => svg`
    ${path("M100 96v48M80 144h40", "none", WALL, 4)}
    ${rect(52, 20, 100, 76, DARK, WALL, 2)}
    ${rect(58, 26, 42, 30, "#0e2a44")}${rect(104, 26, 42, 30, "#0e2a44")}
    ${rect(58, 60, 88, 30, "#0e2a44")}
    ${path("M60 50l10-8 8 4 10-12 10 6M106 48l8-14 10 10 8-6 10 4M62 84l20-12 16 6 22-14 22 8", "none", AMBER, 1.5)}`,
  build: () => svg`
    ${path("M40 144V10h116", "none", WALL, 5)}
    ${rect(44, 14, 108, 6, "#7c8796")}
    ${path("M60 30h70M60 40h70", "none", "#9aa3af", 2)}
    ${path("M76 128v-12M120 128v-12", "none", AMBER, 6)}
    ${car(56, 86, RED)}`,
  gate: ({ gate }) => svg`
    ${rect(30, 128, 100, 16, DARK)}
    ${round(56, 132, 6, "#8a8f98")}${round(104, 132, 6, "#8a8f98")}
    ${car(40, 98, "#1e5bd6")}
    <g class="exhaust">${round(30, 116, 5, "#c9ccd1")}${round(20, 110, 7, "#c9ccd1")}</g>
    ${round(110, 46, 28, WHITE, DARK, 3)}
    ${path("M90 60a22 22 0 0 1 40 0", "none", RED, 4)}
    <g transform="rotate(${{ PASS: 50, FAIL: -60 }[gate] ?? 0} 110 46)">${path("M110 46V24", "none", DARK, 3)}</g>
    ${round(110, 46, 4, DARK)}
    ${words(110, 70, "RPM", 8, DARK)}`,
  review: () => svg`
    ${[22, 60, 98, 136].map((x) => svg`${tyre(x, 112, 13)}${path(`M${x + 8} 94l10 10`, "none", AMBER, 4)}`)}`,
  verify: ({ working }) => svg`
    ${path("M96 144V40", "none", "#9aa3af", 4)}
    ${round(96, 34, 22, working ? RED : GREEN, DARK, 3)}
    ${words(96, 39, working ? "WAIT" : "GO", 13, WHITE)}`,
  "hand-over": () => svg`
    ${path("M70 132h80M70 100h80", "none", WHITE, 3)}
    ${path("M80 92v52M150 92v52", "none", WHITE, 1)}
    ${words(144, 124, "P1", 12, WHITE)}
    <g class="brolly">
      ${path("M10 52q30-34 60 0z", RED, DARK)}
      ${path("M40 30v60", "none", DARK, 2)}
    </g>`,
  merged: ({ served }) => svg`
    ${path("M10 30h136", "none", DARK, 4)}
    ${path("M78 0v30", "none", "#9aa3af", 4)}
    ${rect(18, 32, 120, 26, DARK)}
    ${[0, 1, 2, 3, 4].map(
      (n) => svg`<g class="start-light n${n}">${round(32 + n * 23, 45, 8, RED, "#000", 1)}</g>`,
    )}
    ${words(78, 84, "TO MAIN", 14, WHITE)}
    ${served ? words(78, 102, "TEST SESSION", 10, AMBER) : nothing}`,
  test: () => svg`
    ${path("M0 120q60-80 156-60", "none", "#5d6674", 26)}
    ${path("M0 133q60-80 156-60", "none", RED, 3)}
    ${path("M0 133q60-80 156-60", "none", WHITE, 3)}
    <g class="lap">${car(10, 80, GREEN)}</g>
    ${path("M140 10v40", "none", DARK, 2)}
    ${path("M140 10h14v10h-14z", WHITE, DARK, 1)}
    ${path("M140 10h4v5h-4zM148 10h4v5h-4zM144 15h4v5h-4zM152 15h2v5h-2z", DARK)}`,
  done: () => svg`
    ${rect(56, 58, 40, 40, WHITE, DARK)}${words(76, 86, "1", 20, DARK)}
    ${rect(16, 72, 40, 26, "#d8dbe0", DARK)}${words(36, 92, "2", 16, DARK)}
    ${rect(96, 80, 40, 18, "#c9ccd1", DARK)}${words(116, 94, "3", 13, DARK)}
    ${path("M120 14h18l-2 12q-7 7-14 0z", AMBER, DARK)}${path("M129 32v6M122 38h14", "none", AMBER, 3)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 44, y: 50, size: 54 }],
  plan: [{ id: "planner", x: 0, y: 58, size: 48 }],
  build: [{ id: "builder", x: 0, y: 30, size: 48 }],
  gate: [{ id: "gate", x: 2, y: 30, size: 44 }],
  review: [
    { id: "code", x: 3, y: 50, size: 38 },
    { id: "architecture", x: 41, y: 50, size: 38 },
    { id: "security", x: 79, y: 50, size: 38 },
    { id: "interface", x: 117, y: 50, size: 38 },
  ],
  verify: [{ id: "verifier", x: 10, y: 64, size: 52 }],
  "hand-over": [{ id: "courier", x: 14, y: 56, size: 52 }],
  test: [{ id: "tester", x: 88, y: 0, size: 46 }],
  done: [{ id: "analyst", x: 56, y: 16, size: 40 }],
};

const copy = {
  name: "Pit lane",
  floor: "The pit lane and the race, from scrutineering to the podium. Scroll sideways to see all of it.",
  crates: "Cars",
  stops: {
    intake: "Scrutineering",
    plan: "Strategy wall",
    build: "Garage",
    gate: "Dyno",
    review: "Pit stop",
    verify: "Final checks",
    "hand-over": "The grid",
    merged: "Lights out",
    test: "Race laps",
    done: "Podium",
  },
  stats: {
    running: "On track",
    asking: "Flags for you",
    toReview: "On the grid",
    shipped: "Finished, 24 h",
    tokens: "Fuel (tokens)",
  },
  round: (round, limit) => `LAP ${round}/${limit}`,
  rework: "◀ Box, box: back to the garage",
  aside: "Flag: needs you",
  scrap: "DNF",
  moreShipped: (count) => `+${count} more finishers`,
  log: "Race control",
  quiet: "The track is quiet. Label an issue to start a session.",
  tray: { title: "Race control: flags for you", calm: "Green flag. All clear." },
};

const SAYS = {
  intake: (n) => `Car #${n} at scrutineering.`,
  plan: (n) => `The strategy wall plans #${n}.`,
  build: (n, round, limit) =>
    round > 1 ? `Box, box! #${n} back to the garage, lap ${round} of ${limit}.` : `#${n} built up in the garage.`,
  gate: (n) => `#${n} on the dyno.`,
  review: (n) => `Pit stop for #${n}.`,
  verify: (n) => `Final checks on #${n}.`,
  "hand-over": (n) => `#${n} lines up on the grid.`,
  "handed-over": (n) => `#${n} waits on the grid for the stewards.`,
  "needs-info": (n) => `Yellow flag: #${n} has a question for you.`,
  "needs-human": (n) => `Red flag: #${n} is stopped and needs you.`,
  "needs-design": (n) => `Yellow flag: #${n}'s car setup needs your sign-off.`,
  merged: (n) => `Lights out for #${n}: merged to main.`,
  test: (n) => `#${n} races on the test circuit.`,
  analysis: (n) => `Debrief of #${n}'s race.`,
  delivered: (n) => `Chequered flag! #${n} finishes.`,
  dropped: (n) => `#${n} retires: DNF.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
