// The retro arcade: original pixel art of an imaginary game, in which each job is a player that
// runs from the coin slot through the levels to the high-score table. Rounds are lives; the
// reviewers are a boss rush, each with the health bar of its verdict.
import { rect, words } from "./draw.js";
import { floor, nothing, sayFrom, svg } from "./floor.js";

const VOID = "#0d0221";
const PINK = "#ff2a6d";
const CYAN = "#05d9e8";
const YELLOW = "#f9f002";
const GREEN = "#39ff14";
const PURPLE = "#7b2cbf";
const BRICK = "#b5446e";

/** Rectangles drawn from a list of [x, y, w, h], in one colour, with crisp edges. */
const pixels = (colour, list) =>
  svg`<g fill=${colour} shape-rendering="crispEdges">${list.map(([x, y, w, h]) => svg`<rect x=${x} y=${y} width=${w} height=${h}/>`)}</g>`;

const label = (x, y, text, colour = YELLOW, size = 7) => words(x, y, text, size, colour);

/** A reviewer's health bar, from its mood: full when it passed, empty when it asked for changes. */
const HEALTH = { pleased: [30, GREEN], stern: [6, PINK], working: [18, YELLOW], stressed: [10, YELLOW] };

const ART = {
  intake: () => svg`
    ${pixels(PURPLE, [[70, 6, 72, 138]])}
    ${pixels(VOID, [[78, 26, 56, 44]])}
    ${pixels(CYAN, [[82, 30, 48, 36]])}
    ${pixels(VOID, [[90, 40, 8, 8], [114, 40, 8, 8], [98, 54, 16, 4]])}
    ${pixels(PINK, [[70, 6, 72, 14]])}
    ${pixels(YELLOW, [[100, 96, 12, 4], [86, 80, 8, 8], [118, 82, 6, 6]])}
    <g class="blink">${label(106, 16, "INSERT COIN", VOID, 6)}</g>`,
  plan: () => svg`
    ${[0, 1, 2].flatMap((col) =>
      [0, 1].map((row) => pixels(row === 0 && col === 1 ? PINK : PURPLE, [[56 + col * 32, 22 + row * 34, 26, 26]])),
    )}
    ${[0, 1, 2].flatMap((col) => [0, 1].map((row) => label(69 + col * 32, 39 + row * 34, `${row * 3 + col + 1}`, VOID, 8)))}
    <g class="blink">${pixels(YELLOW, [[86, 18, 34, 3], [86, 51, 34, 3], [86, 18, 3, 36], [117, 18, 3, 36]])}</g>
    ${label(102, 108, "SELECT", CYAN)}`,
  build: () => svg`
    ${pixels(BRICK, [[60, 94, 96, 10], [96, 58, 60, 10], [60, 22, 40, 10]])}
    ${pixels(VOID, [[72, 94, 2, 10], [96, 94, 2, 10], [120, 94, 2, 10], [144, 94, 2, 10], [108, 58, 2, 10], [132, 58, 2, 10], [78, 22, 2, 10]])}
    ${pixels(CYAN, [[66, 32, 4, 62], [82, 32, 4, 62], [66, 44, 20, 3], [66, 60, 20, 3], [66, 76, 20, 3]])}
    <g class="coins">${pixels(YELLOW, [[110, 40, 8, 10], [130, 40, 8, 10], [120, 76, 8, 10]])}</g>`,
  gate: ({ gate }) => svg`
    ${pixels("#c0c0c0", [[96, 14, 4, 130]])}
    ${pixels({ PASS: GREEN, FAIL: PINK }[gate] ?? "#555", [[100, 14, 36, 22]])}
    ${pixels(YELLOW, [[92, 8, 12, 8]])}
    ${label(110, 56, "CHECK", CYAN)}`,
  review: ({ moods }) => svg`
    ${["code", "architecture", "security", "interface"].map((id, n) => {
      const x = 4 + n * 38;
      const [health, colour] = HEALTH[moods[id].mood] ?? [0, "#555"];
      return svg`${pixels("#333", [[x, 98, 32, 8]])}${pixels(colour, [[x + 1, 99, health, 6]])}${label(x + 16, 116, "BOSS", PINK, 6)}`;
    })}`,
  verify: () => svg`
    <g class="sparkle">${pixels(YELLOW, [[96, 20, 8, 8], [88, 28, 24, 8], [72, 36, 56, 8], [80, 44, 40, 8], [76, 52, 16, 8], [108, 52, 16, 8], [72, 60, 8, 8], [120, 60, 8, 8]])}</g>
    ${pixels(VOID, [[92, 40, 4, 4], [104, 40, 4, 4]])}
    ${label(100, 92, "BONUS", PINK, 9)}`,
  "hand-over": () => svg`
    <g class="sparkle">${pixels(CYAN, [[104, 20, 8, 8], [96, 28, 24, 8], [88, 36, 40, 16], [96, 52, 24, 8], [104, 60, 8, 8]])}</g>
    ${pixels("#ffffff", [[100, 32, 4, 4]])}
    ${label(108, 92, "SAVE", YELLOW, 9)}`,
  merged: ({ served }) => svg`
    <g class="portal">
      <ellipse cx="78" cy="70" rx="44" ry="54" fill="none" stroke=${PURPLE} stroke-width="8" stroke-dasharray="14 6"/>
      <ellipse cx="78" cy="70" rx="30" ry="38" fill="none" stroke=${PINK} stroke-width="6" stroke-dasharray="10 6"/>
      <ellipse cx="78" cy="70" rx="16" ry="22" fill=${CYAN} opacity="0.6"/>
    </g>
    ${label(78, 12, "TO MAIN", YELLOW, 8)}
    ${served ? label(78, 140, "TEST WORLD", GREEN, 7) : nothing}`,
  test: () => svg`
    ${pixels(PURPLE, [[70, 30, 60, 114], [70, 22, 10, 8], [90, 22, 10, 8], [110, 22, 10, 8], [120, 22, 10, 8]])}
    ${pixels(VOID, [[94, 104, 14, 40], [80, 50, 10, 14], [110, 50, 10, 14]])}
    <g class="lava">${pixels("#ff6b00", [[0, 136, 156, 8]])}${pixels(YELLOW, [[10, 134, 8, 2], [60, 134, 10, 2], [130, 134, 8, 2]])}</g>`,
  done: () => svg`
    ${pixels("#000", [[4, 4, 92, 60]])}
    ${label(50, 18, "HIGH SCORES", PINK, 7)}
    ${["1ST", "2ND", "3RD"].map((place, n) => svg`${label(22, 32 + n * 12, place, CYAN, 6)}${label(68, 32 + n * 12, "......", YELLOW, 6)}`)}`,
};

const WORKERS = {
  intake: [{ id: "intake", x: 4, y: 56, size: 52 }],
  plan: [{ id: "planner", x: 0, y: 66, size: 50 }],
  build: [{ id: "builder", x: 2, y: 38, size: 50 }],
  gate: [{ id: "gate", x: 20, y: 60, size: 50 }],
  review: [
    { id: "code", x: 0, y: 52, size: 40 },
    { id: "architecture", x: 38, y: 52, size: 40 },
    { id: "security", x: 76, y: 52, size: 40 },
    { id: "interface", x: 114, y: 52, size: 40 },
  ],
  verify: [{ id: "verifier", x: 0, y: 60, size: 50 }],
  "hand-over": [{ id: "courier", x: 4, y: 58, size: 52 }],
  test: [{ id: "tester", x: 4, y: 40, size: 48 }],
  done: [{ id: "analyst", x: 104, y: 6, size: 48 }],
};

const copy = {
  name: "Retro arcade",
  floor: "The game, from the coin slot to the high scores. Scroll sideways to see all of it.",
  crates: "Players",
  stops: {
    intake: "Insert coin",
    plan: "Level select",
    build: "Build zone",
    gate: "Checkpoint",
    review: "Boss rush",
    verify: "Bonus round",
    "hand-over": "Save point",
    merged: "Portal",
    test: "Final stage",
    done: "High scores",
  },
  stats: {
    running: "Players",
    asking: "Paused for you",
    toReview: "Saved",
    shipped: "Cleared, 24 h",
    tokens: "Coins (tokens)",
  },
  round: (round, limit) => "♥".repeat(Math.max(0, limit - round + 1)) || "♡",
  rework: "◀ Continue?",
  aside: "PAUSED: your turn",
  scrap: "GAME OVER",
  moreShipped: (count) => `+${count} MORE`,
  log: "Game log",
  quiet: "INSERT COIN: label an issue to start a game.",
  tray: { title: "Player 2: your turn", calm: "Nobody is paused. Keep playing." },
};

const SAYS = {
  intake: (n) => `#${n} inserts a coin.`,
  plan: (n) => `#${n} picks a level.`,
  build: (n, round, limit) =>
    round > 1 ? `#${n} continues: ${limit - round + 1} lives left.` : `#${n} enters the build zone.`,
  gate: (n) => `#${n} reaches the checkpoint.`,
  review: (n) => `Boss rush! #${n} takes on the bosses.`,
  verify: (n) => `#${n} enters the bonus round.`,
  "hand-over": (n) => `#${n} saves the game.`,
  "handed-over": (n) => `#${n} waits at the save point for a human player.`,
  "needs-info": (n) => `PAUSE: #${n} asks you a question.`,
  "needs-human": (n) => `PAUSE: #${n} is stuck. Your turn.`,
  "needs-design": (n) => `PAUSE: #${n}'s level map needs your OK.`,
  merged: (n) => `#${n} jumps through the portal to main.`,
  test: (n) => `#${n} on the final stage.`,
  analysis: (n) => `Watching the replay of #${n}.`,
  delivered: (n) => `STAGE CLEAR! #${n}.`,
  dropped: (n) => `GAME OVER for #${n}.`,
};

export const { update, tray } = floor({
  copy,
  workers: WORKERS,
  art: (stop, context) => ART[stop](context),
  say: sayFrom(SAYS),
});
