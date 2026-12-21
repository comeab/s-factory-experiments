// The metro map: the line as a transit diagram, with a station per stop, wayfinding signs, and a
// train per job. Rework takes the loop line; a job that needs the developer waits at a red signal.
// The plainest of the floors, made to be read across a room.
import { path, round } from "./draw.js";
import { floor, sayFrom, svg } from "./floor.js";

const INK = "#1a2b4c";
const PANEL = "#ffffff";

/** A wayfinding pictogram in a rounded panel. */
const sign = (strokes) => svg`
  <rect x="88" y="40" width="56" height="56" rx="10" fill=${INK}/>
  <g transform="translate(88 40)" fill="none" stroke=${PANEL} stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    ${strokes}
  </g>`;

/** The station's mark on the line, under its sign: a tick, an interchange, or the terminus. */
const marker = (kind = "stop") => {
  if (kind === "interchange")
    return svg`${round(78, 155, 11, PANEL, INK, 4)}${round(78, 155, 4, INK)}`;
  if (kind === "terminus") return svg`${path("M12 142h12v26h-12z", INK)}`;
  return round(78, 155, 8, PANEL, INK, 4);
};

const PICTOGRAMS = {
  intake: svg`<path d="M12 18h32v22H12zM12 18l16 12 16-12"/>`,
  plan: svg`<path d="M10 16l12-4 12 4 12-4v28l-12 4-12-4-12 4zM22 12v28M34 16v28"/>`,
  build: svg`<path d="M38 12a8 8 0 0 0-10 10L14 36a3 3 0 0 0 6 6l14-14a8 8 0 0 0 10-10l-5 5-5-1-1-5z"/>`,
  gate: svg`<path d="M10 44V20M46 44V20M10 28h14M32 28h14M24 22l8 12"/>`,
  review: svg`<path d="M24 32a10 10 0 1 0 0-.1M31 39l10 10"/>`,
  verify: svg`<path d="M12 28l10 10 22-22"/>`,
  "hand-over": svg`<path d="M16 10h24a4 4 0 0 1 4 4v24H12V14a4 4 0 0 1 4-4zM12 28h32M20 44l-4 4M36 44l4 4M20 34h1M35 34h1"/>`,
  merged: svg`<path d="M10 20h30l-6-6M46 36H16l6 6"/>`,
  test: svg`<path d="M28 10a4 4 0 1 0 0 .1M28 18v14M20 24l8-4 8 4M22 46l6-14 6 14"/>`,
  done: svg`<path d="M14 46V10M14 12h26l-6 8 6 8H14"/>`,
};

const MARKERS = { merged: "interchange", done: "terminus" };

const ART = Object.fromEntries(
  Object.entries(PICTOGRAMS).map(([stop, strokes]) => [
    stop,
    () => svg`${sign(strokes)}${marker(MARKERS[stop])}`,
  ]),
);

const WORKERS = Object.fromEntries(
  [
    ["intake", "intake"],
    ["plan", "planner"],
    ["build", "builder"],
    ["gate", "gate"],
    ["verify", "verifier"],
    ["hand-over", "courier"],
    ["test", "tester"],
    ["done", "analyst"],
  ].map(([stop, id]) => [stop, [{ id, x: 22, y: 44, size: 54 }]]),
);
WORKERS.review = [
  { id: "code", x: 2, y: 12, size: 38 },
  { id: "architecture", x: 44, y: 12, size: 38 },
  { id: "security", x: 2, y: 56, size: 38 },
  { id: "interface", x: 44, y: 56, size: 38 },
];

const copy = {
  name: "Metro map",
  floor: "The line, from Intake to the Terminus. Scroll sideways to see all of it.",
  crates: "Trains",
  stops: {
    intake: "Intake",
    plan: "Plan Street",
    build: "Build Yard",
    gate: "Gate",
    review: "Review Square",
    verify: "Verify",
    "hand-over": "Hand-over",
    merged: "Main Central",
    test: "Test Park",
    done: "Terminus",
  },
  stats: {
    running: "Trains running",
    asking: "Signals at red",
    toReview: "At the platform",
    shipped: "Arrived, 24 h",
    tokens: "Power (tokens)",
  },
  round: (round, limit) => `Loop ${round}/${limit}`,
  rework: "◀ Loop line",
  aside: "Signal at red: needs you",
  scrap: "Out of service",
  moreShipped: (count) => `+${count} more arrived`,
  log: "Service updates",
  quiet: "No trains running. Label an issue to start a service.",
  tray: { title: "Signals at red: needs you", calm: "Good service on the whole line." },
};

const SAYS = {
  intake: (n) => `#${n} enters service at Intake.`,
  plan: (n) => `#${n} calls at Plan Street.`,
  build: (n, round, limit) =>
    round > 1 ? `#${n} takes the loop line, loop ${round} of ${limit}.` : `#${n} arrives at Build Yard.`,
  gate: (n) => `#${n} passes through Gate.`,
  review: (n) => `#${n} calls at Review Square.`,
  verify: (n) => `#${n} calls at Verify.`,
  "hand-over": (n) => `#${n} at the Hand-over platform.`,
  "handed-over": (n) => `#${n} held at Hand-over for a crew change.`,
  "needs-info": (n) => `Signal at red: #${n} has a question for you.`,
  "needs-human": (n) => `Signal failure: #${n} needs you.`,
  "needs-design": (n) => `Signal at red: #${n}'s route plan needs you.`,
  merged: (n) => `#${n} arrives at Main Central.`,
  test: (n) => `#${n} runs on to Test Park.`,
  analysis: (n) => `#${n} checked at the depot.`,
  delivered: (n) => `#${n} terminates here.`,
  dropped: (n) => `#${n} taken out of service.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop) => ART[stop](),
  say: sayFrom(SAYS),
});

