// The isometric floor's geometry: how a point of the floor shows on the screen, and where each crate
// stands on it. Nothing here touches the page, so the factory's tests read it too.
//
// The floor is seen from above and turned 30 degrees, so that the long line fits a screen. World
// coordinates: x along the line, from receiving to the warehouse; y towards the viewer, from the back
// wall to the front; z up. One unit is one pixel of the drawing at its natural size.

import { STOPS } from "../line.js";

const TURN = Math.PI / 6;
const CA = Math.cos(TURN);
const SA = Math.sin(TURN);
/** How flat the floor looks, and how tall the things on it. */
const SQUASH = 0.5;
const RISE = 0.9;

/** Where a point of the floor shows on the drawing: [across, down]. */
export const project = (x, y, z = 0) => [x * CA - y * SA, (x * SA + y * CA) * SQUASH - z * RISE];

/** How near the viewer a point of the floor is: what is nearer is drawn over what is farther. */
export const nearness = (x, y) => x * SA + y * CA;

/** The SVG transforms that lay a flat drawing on the floor, and on a wall that faces the viewer. */
export const ON_FLOOR = [CA, SA * SQUASH, -SA, CA * SQUASH];
export const ON_FRONT = [CA, SA * SQUASH, 0, RISE];

const fixed = (n) => Math.round(n * 10) / 10;
const points = (corners) => corners.map(([x, y, z]) => project(x, y, z).map(fixed).join(",")).join(" ");

/**
 * The three faces of a box that the viewer sees, as SVG polygon points: its top, its front (facing
 * the viewer, along the line) and its side (the end towards the warehouse).
 */
export function boxFaces(x, y, z, w, d, h) {
  return {
    top: points([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]]),
    front: points([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]]),
    side: points([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]]),
  };
}

// ---- The floor's plan --------------------------------------------------------------------------

/** How far apart the stops stand along the line. */
export const PITCH = 124;
/** The bands of the floor, from the back wall to the front. */
export const PLAN = {
  machines: [0, 58],
  walkway: 70,
  rework: [80, 92],
  belt: [112, 144],
  beltTop: 6,
  pallet: [160, 200],
  palletTop: 6,
  shelves: [4, 46],
  rack: [10, 50],
  bin: [160, 198],
};
export const FLOOR = { x: [-28, STOPS.length * PITCH + 8], y: [-18, 220], thick: 10 };

export const stopX = (stop) => STOPS.indexOf(stop) * PITCH;

/** The drawing's box: [left, top, width, height], with room above for the signs. */
export function viewBox() {
  const corners = [];
  for (const x of FLOOR.x) for (const y of FLOOR.y) corners.push(project(x, y, 0), project(x, y, -FLOOR.thick));
  corners.push(project(FLOOR.x[0], FLOOR.y[0], 140), project(FLOOR.x[1], FLOOR.y[0], 140));
  const across = corners.map(([a]) => a);
  const down = corners.map(([, b]) => b);
  const left = Math.floor(Math.min(...across)) - 8;
  const top = Math.floor(Math.min(...down)) - 8;
  return [left, top, Math.ceil(Math.max(...across)) + 8 - left, Math.ceil(Math.max(...down)) + 8 - top];
}

// ---- Crates ------------------------------------------------------------------------------------

const SMALL = 22;
const LARGE = 32;

/** A crate's edge: larger for a job that has written more, so the heavy ones stand out. */
export function crateSize(job) {
  const thousands = (job.tokens?.written ?? 0) / 1000;
  return Math.round(Math.min(LARGE, SMALL + Math.sqrt(thousands)));
}

/** How many crates stand side by side at a stop; more are stacked on them. */
const ACROSS = 3;

/**
 * Where each placed job's crate stands: its corner nearest the back wall and the start of the line,
 * its edge, and how many crates are under it. Crates past the third at a stop stack on the first
 * ones, so a queue grows into a pile the eye finds.
 */
export function crateSpots(placed) {
  const height = new Map();
  return placed
    .toSorted((a, b) => a.slot - b.slot)
    .map((place) => {
      const size = crateSize(place.job);
      const x0 = stopX(place.stop);
      const { lane, slot } = place;
      if (lane === "shipped") {
        const column = slot % 3;
        const shelf = Math.floor(slot / 3);
        return {
          place,
          size,
          level: 0,
          x: x0 + 12 + column * 34 + (32 - size) / 2,
          y: PLAN.rack[0] + (PLAN.rack[1] - PLAN.rack[0] - size) / 2,
          z: PLAN.shelves[shelf] ?? PLAN.shelves.at(-1),
        };
      }
      if (lane === "scrap") {
        return { place, size, level: 0, x: x0 + 66 + slot * 14, y: PLAN.bin[0] + 8, z: 4 };
      }
      const [from, to] = lane === "aside" ? PLAN.pallet : PLAN.belt;
      const floor = lane === "aside" ? PLAN.palletTop : PLAN.beltTop;
      const across = Math.min(place.count, ACROSS);
      const column = slot % ACROSS;
      const level = Math.floor(slot / ACROSS);
      const room = (PITCH - 20) / across;
      const key = `${place.stop} ${lane} ${column}`;
      const under = height.get(key) ?? 0;
      height.set(key, under + size);
      return {
        place,
        size,
        level,
        x: x0 + 10 + (column + 0.5) * room - size / 2,
        y: (from + to - size) / 2,
        z: floor + under,
      };
    });
}

/**
 * Where a crate's picture goes on the drawing, and its order: the box around the crate as drawn,
 * from the drawing's corner, and a stacking order that puts nearer and higher crates in front.
 */
export function crateBox({ x, y, z, size, level }, [left, top]) {
  const [across, down] = project(x, y, z);
  return {
    left: across - size * SA - left,
    top: down - size * RISE - top,
    width: size * (CA + SA),
    height: size * (RISE + (SA + CA) * SQUASH),
    order: Math.round(nearness(x + size, y + size)) * 10 + level,
  };
}

/** The faces of a crate of this edge, in its own box, with the line its number sits on. */
export function crateFaces(size) {
  const faces = boxFaces(0, 0, 0, size, size, size);
  const shift = ([a, b]) => [a + size * SA, b + size * RISE];
  const move = (text) =>
    text
      .split(" ")
      .map((pair) => shift(pair.split(",").map(Number)).map(fixed).join(","))
      .join(" ");
  const [labelX, labelY] = shift(project(size * 0.5, size, size * 0.38));
  return {
    top: move(faces.top),
    front: move(faces.front),
    side: move(faces.side),
    tape: move(points([[size * 0.4, 0, size], [size * 0.6, 0, size], [size * 0.6, size, size], [size * 0.4, size, size]])),
    label: { x: fixed(labelX), y: fixed(labelY), matrix: ON_FRONT },
    width: fixed(size * (CA + SA)),
    height: fixed(size * (RISE + (SA + CA) * SQUASH)),
  };
}
