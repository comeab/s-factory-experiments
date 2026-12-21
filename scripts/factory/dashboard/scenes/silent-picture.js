// The silent picture: a black-and-white factory of giant gears, told in intertitles, with a piano
// roll of the latest moves. Its worker is an original character in a bowler hat: a nod to the
// silent comedies of factory life, not any film's or actor's likeness.
import { floor, html, nothing, svg } from "./floor.js";
import { events } from "../line.js";

const INK = "#1b1a18";
const SOOT = "#3a3733";
const IRON = "#6f6b63";
const ASH = "#9c968a";
const BONE = "#d9d3c4";
const PAPER = "#ece6d6";

/** A gear's outline: `teeth` teeth around a wheel of radius `r`. */
function gearPath(cx, cy, r, teeth) {
  const inner = r * 0.8;
  const step = (2 * Math.PI) / teeth;
  const points = [];
  for (let n = 0; n < teeth; n += 1) {
    const a = n * step;
    for (const [angle, radius] of [
      [a, inner],
      [a + step * 0.12, r],
      [a + step * 0.42, r],
      [a + step * 0.54, inner],
    ]) {
      points.push(`${(cx + radius * Math.cos(angle)).toFixed(1)},${(cy + radius * Math.sin(angle)).toFixed(1)}`);
    }
  }
  return `M${points.join("L")}Z`;
}

const gear = (cx, cy, r, teeth, turn = "cw", fill = SOOT) => svg`
  <g class="gear ${turn}">
    <path d=${gearPath(cx, cy, r, teeth)} fill=${fill} stroke=${INK} stroke-width="1.5"/>
    <circle cx=${cx} cy=${cy} r=${r * 0.55} fill="none" stroke=${INK} stroke-width="1.5"/>
    <path d="M${cx - r * 0.55} ${cy}h${r * 1.1}M${cx} ${cy - r * 0.55}v${r * 1.1}" stroke=${INK} stroke-width=${Math.max(2, r / 9)}/>
    <circle cx=${cx} cy=${cy} r=${r * 0.16} fill=${ASH} stroke=${INK}/>
  </g>`;

const title = (x, y, text, size = 13, fill = PAPER) =>
  svg`<text x=${x} y=${y} text-anchor="middle" font-size=${size} fill=${fill} class="marquee">${text}</text>`;

const NEEDLE = { PASS: 50, FAIL: -50 };

const ART = {
  intake: () => svg`
    ${gear(120, 34, 32, 12)}
    <path d="M14 144V46q0-28 34-28t34 28v98z" fill=${SOOT} stroke=${BONE} stroke-width="2"/>
    <path d="M24 140V52q0-22 24-22t24 22v88z" fill=${INK}/>
    <circle cx="64" cy="98" r="3" fill=${BONE}/>
    ${title(48, 12, "ENTRANCE", 10, BONE)}`,
  plan: () => svg`
    ${gear(26, 26, 24, 10, "ccw")}
    <path d="M70 100l-8 44M138 100l8 44" stroke=${IRON} stroke-width="4"/>
    <rect x="58" y="30" width="92" height="72" fill="#2a2926" stroke=${ASH} stroke-width="4"/>
    <path d=${gearPath(86, 62, 16, 9)} fill="none" stroke=${BONE} stroke-width="1.2"/>
    <path d=${gearPath(118, 72, 11, 7)} fill="none" stroke=${BONE} stroke-width="1.2"/>
    <path d="M70 92h70M104 40l8 8-8 8" stroke=${BONE} stroke-width="1.2" fill="none"/>`,
  build: () => svg`
    ${gear(108, 56, 46, 14)}
    ${gear(150, 116, 20, 9, "ccw", IRON)}
    <path d="M72 110l14-8 14 8v16l-14 8-14-8z" fill=${ASH} stroke=${INK} stroke-width="1.5"/>
    <circle cx="86" cy="118" r="5" fill=${INK}/>
    <g class="wrench">
      <path d="M86 118l46-38" stroke=${BONE} stroke-width="7" stroke-linecap="round"/>
      <path d="M126 70a10 10 0 1 0 14 14l-6-2-4-6z" fill=${BONE} stroke=${INK}/>
    </g>`,
  gate: ({ gate }) => svg`
    ${gear(20, 40, 18, 9, "ccw")}
    <rect x="118" y="6" width="14" height="40" fill=${SOOT} stroke=${INK}/>
    <g class="steam">
      <circle cx="125" cy="0" r="6" fill=${BONE} opacity="0.6"/>
      <circle cx="132" cy="-10" r="8" fill=${BONE} opacity="0.4"/>
    </g>
    <rect x="28" y="40" width="104" height="104" rx="18" fill=${IRON} stroke=${INK} stroke-width="2"/>
    ${[48, 108].flatMap((x) => [56, 128].map((y) => svg`<circle cx=${x} cy=${y} r="2.5" fill=${INK}/>`))}
    <circle cx="80" cy="88" r="24" fill=${PAPER} stroke=${INK} stroke-width="3"/>
    <path d="M62 88a18 18 0 0 1 36 0" fill="none" stroke=${INK} stroke-dasharray="2 4"/>
    <g transform="rotate(${NEEDLE[gate] ?? 0} 80 88)" class="needle">
      <path d="M80 88V68" stroke=${INK} stroke-width="3" stroke-linecap="round"/>
    </g>
    <circle cx="80" cy="88" r="4" fill=${INK}/>`,
  review: () => svg`
    ${gear(78, 34, 34, 13, "cw", "#2e2c29")}
    <rect x="2" y="96" width="152" height="12" fill=${SOOT} stroke=${BONE}/>
    <path d="M12 108v36M144 108v36" stroke=${BONE} stroke-width="3"/>`,
  verify: () => svg`
    ${gear(132, 112, 24, 10, "ccw")}
    <path d="M60 144h40M80 144V44" stroke=${BONE} stroke-width="5"/>
    <g class="balance">
      <path d="M38 44h84" stroke=${BONE} stroke-width="4" stroke-linecap="round"/>
      <path d="M42 44l-12 34M42 44l12 34M118 44l-12 34M118 44l12 34" stroke=${ASH} stroke-width="1.2"/>
      <path d="M26 78h32q-4 10-16 10t-16-10zM102 78h32q-4 10-16 10t-16-10z" fill=${ASH} stroke=${INK}/>
    </g>
    <circle cx="80" cy="44" r="5" fill=${PAPER} stroke=${INK}/>`,
  "hand-over": () => svg`
    ${gear(122, 30, 26, 11)}
    <path d="M62 140V70M62 140h60" stroke=${BONE} stroke-width="4" fill="none"/>
    <circle cx="70" cy="140" r="5" fill=${INK} stroke=${BONE}/>
    <rect x="68" y="84" width="54" height="50" fill=${PAPER} stroke=${INK} stroke-width="1.5"/>
    <path d="M95 84v50M68 109h54" stroke=${INK} stroke-width="2"/>
    <path d="M95 84q-12-14-14 0q2 6 14 0q12-14 14 0q-2 6-14 0z" fill="none" stroke=${INK} stroke-width="1.5"/>`,
  merged: ({ served }) => svg`
    <path d="M18 144L44 80M138 144L112 80" stroke=${BONE} stroke-width="22" opacity="0.12"/>
    <rect x="8" y="10" width="140" height="68" fill=${SOOT} stroke=${BONE} stroke-width="2"/>
    ${Array.from({ length: 12 }, (_, n) => svg`<circle cx=${16 + n * 11.3} cy="16" r="2.6" class="bulb" fill="#f5e7b0"/><circle cx=${16 + n * 11.3} cy="72" r="2.6" class="bulb" fill="#f5e7b0"/>`)}
    ${title(78, 40, "NOW SHOWING", 13)}
    ${title(78, 62, "ON MAIN", 17)}
    ${served ? title(78, 96, "TEST SCREENING TONIGHT", 9, BONE) : nothing}`,
  test: () => svg`
    <path d="M0 0h52q-10 60 4 144H0z" fill="#4a4540" stroke=${INK}/>
    <path d="M156 0h-52q10 60-4 144h56z" fill="#4a4540" stroke=${INK}/>
    <path d="M12 0v144M26 0q-6 70 6 144M140 0q4 70-4 144" stroke=${INK} stroke-width="1" opacity="0.6"/>
    <path d="M0 0h156v12q-78 14-156 0z" fill=${SOOT} stroke=${INK}/>
    ${[40, 62, 84, 106].map((x) => svg`<path d="M${x} 144l4-8h8l4 8z" fill="#f5e7b0" class="footlight"/>`)}`,
  done: () => svg`
    <rect x="6" y="6" width="144" height="70" fill=${INK} stroke=${BONE} stroke-width="2"/>
    <rect x="11" y="11" width="134" height="60" fill="none" stroke=${BONE} stroke-width="0.8"/>
    ${title(78, 48, "THE END", 22)}
    <path d="M40 60h76" stroke=${BONE} stroke-width="0.8"/>`,
};

/** The great gear that swallows a stop's worker while a job there needs rescuing. */
const MAW = svg`<g class="maw">${gear(78, 70, 64, 18, "cw", "none")}</g>`;

const WORKERS = {
  intake: [{ id: "intake", x: 92, y: 62, size: 52 }],
  plan: [{ id: "planner", x: 2, y: 56, size: 54 }],
  build: [{ id: "builder", x: 4, y: 52, size: 54 }],
  gate: [{ id: "gate", x: 2, y: 84, size: 44 }],
  review: [
    { id: "code", x: 3, y: 54, size: 38 },
    { id: "architecture", x: 41, y: 54, size: 38 },
    { id: "security", x: 79, y: 54, size: 38 },
    { id: "interface", x: 117, y: 54, size: 38 },
  ],
  verify: [{ id: "verifier", x: 2, y: 62, size: 50 }],
  "hand-over": [{ id: "courier", x: 4, y: 60, size: 52 }],
  test: [{ id: "tester", x: 54, y: 52, size: 50 }],
  done: [{ id: "analyst", x: 112, y: 4, size: 40 }],
};

const copy = {
  name: "Silent picture",
  floor: "The factory of gears, from the entrance to the end. Scroll sideways to see all of it.",
  crates: "Jobs in the picture",
  stops: {
    intake: "Entrance",
    plan: "Drawing Board",
    build: "Bolt Bench",
    gate: "Great Machine",
    review: "The Critics",
    verify: "The Scales",
    "hand-over": "Wrapping Room",
    merged: "Premiere",
    test: "The Stage",
    done: "The End",
  },
  stats: {
    running: "In production",
    asking: "Your cue",
    toReview: "Before the press",
    shipped: "Premiered, 24 h",
    tokens: "Film spent (tokens)",
  },
  round: (round) => `Take ${round}`,
  rework: "◀ Take it again",
  aside: "Your cue!",
  scrap: "Cutting-room floor",
  moreShipped: (count) => `+${count} more in the archive`,
  log: "Piano roll",
  quiet: "The factory sleeps. Our hero awaits work.",
  tray: {
    title: "Your cue",
    calm: "No cue for you. The picture rolls on.",
  },
};

const SAYS = {
  intake: (n) => `A new arrival! #${n} steps through the door.`,
  plan: (n) => `The draughtsman ponders #${n}…`,
  build: (n, round) =>
    round > 1 ? `Back to the bench! #${n}, take ${round}.` : `Bolts! Nuts! #${n} takes shape.`,
  gate: (n) => `The Great Machine judges #${n}.`,
  review: (n) => `Four stern critics regard #${n}.`,
  verify: (n) => `Upon the scales: #${n}.`,
  "hand-over": (n) => `#${n} is wrapped for its public.`,
  "handed-over": (n) => `#${n} awaits the gentlemen of the press.`,
  "needs-info": (n) => `A question, if you please! #${n} awaits your word.`,
  "needs-human": (n) => `Caught in the works! #${n} needs rescuing.`,
  merged: (n) => `#${n} premieres on main!`,
  test: (n) => `#${n} takes the stage before an audience.`,
  analysis: (n) => `In the back office, the reckoning of #${n}.`,
  delivered: (n) => `The End. #${n} is delivered.`,
  dropped: (n) => `#${n} ends on the cutting-room floor.`,
};

const say = ({ issue, stage, round }) => (SAYS[stage] ?? ((n) => `#${n}: ${stage}.`))(issue, round);

/** The intertitle: the latest move, as a card between the scenes. */
function intertitle({ jobs }) {
  const [latest] = events(jobs, 1);
  return html`<figure class="intertitle">
    <p>${latest ? say(latest) : copy.quiet}</p>
  </figure>`;
}

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  hat: "bowler",
  top: intertitle,
  art: (stop, context) => svg`
    ${ART[stop]({
      ...context,
      served: context.jobs.some((job) => job.stage === "merged" && job.served),
    })}
    ${context.caught ? MAW : nothing}`,
  say,
});
