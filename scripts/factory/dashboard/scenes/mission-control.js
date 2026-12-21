// Mission control: each job a mission, from its proposal to the launch pad, into orbit and back
// down. The reviewers sit at the go/no-go consoles, each light showing its own verdict; a job that
// needs the developer calls Houston.
import { path, rect, round, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const NIGHT = "#08101f";
const PANEL = "#16294a";
const EDGE = "#3b5b8f";
const GLOW = "#39ff88";
const AMBER = "#ffb000";
const RED = "#ff4d4d";
const HULL = "#e9eef6";

const screen = (x, y, w, h) => rect(x, y, w, h, NIGHT, EDGE, 2);

const rocket = (x, y, scale = 1) => svg`
  <g transform="translate(${x} ${y}) scale(${scale})">
    ${path("M0 0q10-14 20 0v48h-20z", HULL, "#9fb3d1")}
    ${path("M0 34l-8 18h8zM20 34l8 18h-8z", RED)}
    ${round(10, 14, 4, "#5aa9ff", "#9fb3d1", 1)}
    ${path("M3 48h14l3 6h-20z", "#7b8aa3")}
  </g>`;

/** The light of a go/no-go console, from its reviewer's mood. */
const POLL = {
  pleased: [GLOW, "GO"],
  stern: [RED, "NO GO"],
  working: [AMBER, "…"],
  stressed: [AMBER, "…"],
  stuck: [RED, "HOLD"],
  puzzled: [AMBER, "HOLD"],
};

const ART = {
  intake: () => svg`
    ${screen(66, 26, 84, 58)}
    ${words(108, 44, "PROPOSAL", 10, GLOW)}
    ${path("M76 54h64M76 62h52M76 70h58", "none", "#2f6f4c", 2)}
    ${rect(60, 96, 96, 48, PANEL, EDGE)}`,
  plan: () => svg`
    ${screen(48, 10, 104, 74)}
    ${round(84, 48, 10, "#2a6fdb")}
    ${path("M64 60q20-40 56-30t20 30", "none", GLOW, 1.5)}
    ${round(140, 58, 3, AMBER)}
    ${rect(44, 96, 112, 48, PANEL, EDGE)}`,
  build: () => svg`
    ${path("M40 144V10h76v134M40 40h76M40 80h76M40 120h76M40 10l76 30M116 40l-76 40M40 80l76 40", "none", "#4a6390", 2)}
    ${rocket(66, 46, 1.2)}
    <g class="weld">${round(64, 92, 3, AMBER)}</g>`,
  gate: ({ gate }) => svg`
    ${path("M30 144V20h96v124", "none", "#4a6390", 4)}
    ${rect(30, 20, 96, 10, PANEL, EDGE)}
    ${path("M62 30h32v24l-8 16h-16l-8-16z", "#b9c4d6", "#7b8aa3")}
    <g class="plume">${path("M68 70h20l10 50q-20 16-40 0z", AMBER)}${path("M72 70h12l6 34q-12 10-24 0z", "#fff4c2")}</g>
    ${round(78, 12, 6, { PASS: GLOW, FAIL: RED }[gate] ?? "#30405e", EDGE)}`,
  review: ({ moods }) => svg`
    ${["code", "architecture", "security", "interface"].map((id, n) => {
      const x = 4 + n * 38;
      const [light, said] = POLL[moods[id].mood] ?? ["#30405e", ""];
      return svg`
        ${rect(x, 96, 34, 48, PANEL, EDGE)}
        ${rect(x + 4, 100, 26, 12, NIGHT, EDGE, 1)}
        ${round(x + 17, 124, 6, light, EDGE, 1)}
        ${words(x + 17, 109, said, 8, light)}`;
    })}`,
  verify: () => svg`
    ${screen(54, 30, 98, 46)}
    ${words(103, 62, "T-00:10", 20, AMBER)}
    ${rect(50, 96, 106, 48, PANEL, EDGE)}`,
  "hand-over": () => svg`
    ${path("M132 144V12M150 144V12M132 30h18M132 60h18M132 90h18M132 120h18M132 30l18 30M132 60l18 30M132 90l18 30", "none", "#4a6390", 2)}
    ${path("M120 52h12", "none", "#4a6390", 3)}
    ${rocket(98, 52, 1.4)}
    ${rect(80, 132, 76, 12, "#4a6390")}`,
  merged: ({ served }) => svg`
    <g class="ascent">
      ${rocket(36, 40, 1.1)}
      ${path("M39 102h16l6 22q-14 8-28 0z", AMBER)}
    </g>
    ${[24, 48, 78, 108, 132].map((x, n) => round(x, 134 - (n % 2) * 6, 16, "#c9d3e3", "#9fb3d1", 1))}
    ${words(112, 40, "TO MAIN", 12, GLOW)}
    ${served ? words(112, 58, "TEST ORBIT", 10, AMBER) : nothing}`,
  test: () => svg`
    ${path("M30 80a60 30 0 1 0 120 0a60 30 0 1 0 -120 0", "none", "#3b5b8f", 1.5)}
    ${round(90, 80, 26, "#2a6fdb", "#5aa9ff")}
    ${path("M74 70q8-8 16 0t14 8M80 92q10-4 18 2", "none", "#3fb950", 4)}
    <g class="satellite">${rect(146, 76, 8, 8, HULL)}${rect(138, 78, 6, 4, "#5aa9ff")}${rect(156, 78, 6, 4, "#5aa9ff")}</g>`,
  done: () => svg`
    ${path("M10 40q22-36 44 0z", "#ff8a3d", "#ffd3b0")}
    ${path("M10 40l22 26M54 40l-22 26M32 22v44", "none", "#c9d3e3", 1)}
    ${path("M24 66h16l4 10h-24z", HULL)}
    ${rect(100, 2, 54, 56, PANEL, EDGE)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 2, y: 52, size: 54 }],
  plan: [{ id: "planner", x: 0, y: 60, size: 46 }],
  build: [{ id: "builder", x: 116, y: 72, size: 40 }],
  gate: [{ id: "gate", x: 108, y: 62, size: 44 }],
  review: [
    { id: "code", x: 2, y: 54, size: 38 },
    { id: "architecture", x: 40, y: 54, size: 38 },
    { id: "security", x: 78, y: 54, size: 38 },
    { id: "interface", x: 116, y: 54, size: 38 },
  ],
  verify: [{ id: "verifier", x: 0, y: 54, size: 50 }],
  "hand-over": [{ id: "courier", x: 10, y: 52, size: 50 }],
  test: [{ id: "tester", x: 0, y: 4, size: 44 }],
  done: [{ id: "analyst", x: 104, y: 8, size: 46 }],
};

const copy = {
  name: "Mission control",
  floor: "The mission, from proposal to splashdown. Scroll sideways to see all of it.",
  crates: "Missions",
  stops: {
    intake: "Proposal",
    plan: "Flight plan",
    build: "Assembly bay",
    gate: "Static fire",
    review: "Go / no-go",
    verify: "Countdown",
    "hand-over": "Launch pad",
    merged: "Liftoff",
    test: "In orbit",
    done: "Splashdown",
  },
  stats: {
    running: "In flight",
    asking: "Houston calls",
    toReview: "On the pad",
    shipped: "Splashdowns, 24 h",
    tokens: "Fuel burned (tokens)",
  },
  round: (round, limit) => `TRY ${round}/${limit}`,
  rework: "◀ Scrub and recycle",
  aside: "Houston: needs you",
  scrap: "Scrubbed",
  moreShipped: (count) => `+${count} more recovered`,
  log: "Flight loop",
  quiet: "All quiet on the loop. Label an issue to start a mission.",
  tray: { title: "Houston, we have a problem", calm: "All systems nominal." },
};

const SAYS = {
  intake: (n) => `Mission #${n} proposed.`,
  plan: (n) => `Flight dynamics plots #${n}.`,
  build: (n, round) => (round > 1 ? `#${n} recycled, attempt ${round}.` : `#${n} in the assembly bay.`),
  gate: (n) => `Static fire for #${n}.`,
  review: (n) => `Go / no-go poll for #${n}.`,
  verify: (n) => `T-minus 10 for #${n}.`,
  "hand-over": (n) => `#${n} rolls out to the pad.`,
  "handed-over": (n) => `#${n} holds on the pad for a human go.`,
  "needs-info": (n) => `Houston, #${n} has a question.`,
  "needs-human": (n) => `Houston, we have a problem: #${n}.`,
  "needs-design": (n) => `Houston, #${n}'s flight plan needs your go.`,
  merged: (n) => `Liftoff! #${n} clears the tower for main.`,
  test: (n) => `#${n} in orbit. Checkout under way.`,
  analysis: (n) => `Post-flight review of #${n}.`,
  delivered: (n) => `Splashdown! #${n} recovered.`,
  dropped: (n) => `#${n} scrubbed.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
