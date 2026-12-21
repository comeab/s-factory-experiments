// A face for each member of the crew, in each mood, as SVG markup. The markup is built only from the
// constants below, never from a job's text, so it may go into the page as markup. Nothing here touches
// the page, so the factory's tests read it too.
const INK = "#23201c";
const line = (d, width = 2, color = INK) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const shape = (d, fill) =>
  `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="1.5" stroke-linejoin="round"/>`;
const circle = (cx, cy, r, fill, stroke = INK) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="1.5"/>`;
const dot = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${INK}"/>`;

const HAIR_CAP = "M14.5 33q-1-18 17.5-18t17.5 18q-5-8-17.5-8t-17.5 8z";

/** Each member's look: skin, what is on the head (`hat`), and what is on the face (`extra`). */
const LOOKS = {
  intake: {
    skin: "#f1c7a3",
    hat: shape("M15 30q0-14 17-14t17 14z", "#2f62c8") + shape("M33 27q12-2 22 2q-3 3-11 3z", "#1d4290"),
  },
  planner: {
    skin: "#a86f4c",
    hat:
      shape("M15 29q0-15 17-15t17 15z", "#f2c230") +
      shape("M10 28h44v4h-44z", "#d9a514") +
      line("M32 14v14", 1.5),
  },
  builder: {
    skin: "#d9a57b",
    hat:
      shape(HAIR_CAP, "#5a3b22") +
      shape("M17 8h30v14h-30z", "#4a5262") +
      shape("M22 12h20v5h-20z", "#1b2230"),
  },
  gate: { skin: "#aeb6c2", robot: true, hat: line("M32 19v-8") + circle(32, 9, 3, "#e8590c") },
  code: {
    skin: "#e8b98f",
    hat: shape(HAIR_CAP, "#3b2a1e"),
    extra: `${circle(25, 35, 5.5, "none")}${circle(39, 35, 5.5, "none")}${line("M30.5 35h3", 1.5)}`,
  },
  architecture: {
    skin: "#7a4a2f",
    hat: circle(32, 13, 6, "#1e1a17") + shape(HAIR_CAP, "#1e1a17"),
    extra: shape("M48 22l6-9 2 1.5-6 9z", "#f2c230"),
  },
  security: {
    skin: "#c68b5e",
    hat:
      shape("M14 32q0-18 18-18t18 18z", "#23324d") +
      shape("M32 18l5 2v4q0 4-5 6q-5-2-5-6v-4z", "#f2c230"),
  },
  interface: {
    skin: "#f1c7a3",
    hat: [16, 22, 28, 34, 40, 46]
      .map((x, n) => circle(x + 1, n % 2 ? 19 : 22, 5.5, "#d6336c"))
      .join(""),
  },
  verifier: {
    skin: "#d9a57b",
    hat: shape("M14.5 33q-1-18 17.5-18t17.5 18q-2-10-12-11q-2 4-8 4t-10 7z", "#6b4a2b"),
    extra:
      circle(39, 35, 5.5, "none") +
      line("M44 37q4 6 1 13", 1) +
      shape("M24 55l8-3v6zM40 55l-8-3v6z", "#a12626"),
  },
  courier: {
    skin: "#a86f4c",
    hat: shape("M14 30q2-14 18-14t20 11l-3 3z", "#7a5a3a") + circle(32, 17, 1.5, "#4a3826"),
  },
  tester: {
    skin: "#e8b98f",
    hat:
      shape(HAIR_CAP, "#9a6b3c") +
      shape("M14 23h36v4h-36z", "#39414f") +
      circle(25, 24, 5, "#8fd3f4") +
      circle(39, 24, 5, "#8fd3f4"),
  },
  analyst: {
    skin: "#c68b5e",
    hat: shape("M13.5 44q-3-29 18.5-29t18.5 29l-4-1q1-13-14.5-17q-15 4-14.5 17z", "#2b1d14"),
    extra:
      line("M13 37q0-23 19-23t19 23", 3) +
      shape("M10 33h5v9h-5zM49 33h5v9h-5z", "#39414f") +
      line("M14 42q3 8 12 6", 1.5),
  },
};

/** A peaked cap with a badge, for staff in uniform. */
const uniformCap = (cap, badge) =>
  shape("M18 25q0-11 14-11t14 11z", cap) +
  shape("M15 23h34l-2 6h-30z", cap) +
  circle(32, 21, 2.5, badge) +
  shape("M18 29h28l-3 4h-22z", INK);

/** What a theme may put on every member's head instead of their own. */
const HATS = {
  bowler:
    shape("M18 24q0-14 14-14t14 14z", INK) +
    shape("M10 23h44v4h-44z", INK) +
    `<path d="M18 20h28v2.5h-28z" fill="#6d6a64"/>`,
  toque:
    shape("M17 18q-7-12 6-14q2-7 9-5q7-2 9 5q13 2 6 14z", "#ffffff") +
    shape("M18 16h28v9h-28z", "#ffffff") +
    line("M25 17v7M32 17v7M39 17v7", 1),
  headset:
    shape(HAIR_CAP, "#3b2a1e") +
    line("M13 37q0-23 19-23t19 23", 3) +
    shape("M10 33h5v9h-5zM49 33h5v9h-5z", "#39414f") +
    line("M14 42q3 8 12 6", 1.5) +
    circle(26, 48, 1.8, "#39414f"),
  helmet:
    shape("M14 31q0-17 18-17t18 17z", "#d62828") +
    shape("M30 27q14-4 25 2q-3 4-13 4z", INK) +
    line("M20 19q12-6 24 0", 2.5, "#ffffff"),
  conductor: uniformCap("#1d3557", "#f2c230"),
  postal: uniformCap("#b3261e", "#f2d16b"),
  hood: shape("M10 52Q6 11 32 11T54 52L48 53Q50 23 32 23T16 53Z", "#6b4a2f"),
};
const PARTY_HAT =
  shape("M23 21l9-19 9 19z", "#f2b33d") +
  line("M26 15l9-2M28 9l6-1", 1.5) +
  circle(32, 2.5, 2.5, "#d6336c") +
  `<g class="confetti"><path d="M8 12h4v2h-4zM54 8h4v2h-4zM51 20h3v3h-3z" fill="#2f62c8"/><path d="M12 22h3v3h-3zM56 15h2v4h-2z" fill="#d6336c"/></g>`;

const EYES = {
  dots: dot(25, 35, 2.2) + dot(39, 35, 2.2),
  closed: line("M21.5 35q3.5 2.5 7 0M35.5 35q3.5 2.5 7 0"),
  happy: line("M21.5 36.5q3.5-4 7 0M35.5 36.5q3.5-4 7 0"),
  wide: `${circle(25, 35, 4, "#fff")}${circle(39, 35, 4, "#fff")}${dot(25, 35, 1.8)}${dot(39, 35, 1.8)}`,
  aside: dot(26.5, 35, 2.2) + dot(40.5, 35, 2.2),
  uneven: dot(25, 35, 2.2) + dot(39, 35, 1.5),
};

/** Each mood: its eyes, brows, mouth, and what floats around the face. */
const FACES = {
  idle: {
    eyes: "closed",
    mouth: `<circle cx="32" cy="46" r="1.6" fill="none" stroke="${INK}" stroke-width="1.5"/>`,
    more: `<g class="zz">${line("M47 16h5l-5 6h5M54 7h4l-4 5h4", 1.5)}</g>`,
  },
  working: {
    eyes: "dots",
    brows: "M21 30l7 1.5M43 30l-7 1.5",
    mouth: line("M27 46h8") + `<ellipse cx="34" cy="47.6" rx="2" ry="1.6" fill="#e2697a"/>`,
  },
  pleased: { eyes: "happy", mouth: line("M26 44q6 5 12 0") },
  stern: { eyes: "dots", brows: "M21 28.5l7 3M43 28.5l-7 3", mouth: line("M27 47.5q5-3 10 0") },
  puzzled: {
    eyes: "uneven",
    brows: "M21 31h7M36 28q3.5-3 7 0",
    mouth: line("M27 46q2.5-2 5 0t5 0"),
    more: `<g class="mark">${line("M49 9q0-4 4-4t4 4q0 3-4 4.5v3", 2)}${dot(53, 20.5, 1.3)}</g>`,
  },
  stuck: {
    eyes: "wide",
    brows: "M21 29.5l7-2.5M43 29.5l-7-2.5",
    mouth: `<ellipse cx="32" cy="47" rx="3" ry="3.6" fill="${INK}"/>`,
    more: `<g class="sweat">${shape("M49 25q3 4 0 6.5q-3-2.5 0-6.5z", "#6fb7e8")}${shape("M13 27q2.5 3 0 5q-2.5-2 0-5z", "#6fb7e8")}</g>`,
  },
  stressed: {
    eyes: "dots",
    brows: "M21 31l7-2.5M43 31l-7-2.5",
    mouth: line("M26 46.5q1.5-2 3 0t3 0t3 0t3 0", 1.8),
    more: `<g class="sweat">${shape("M49 25q3 4 0 6.5q-3-2.5 0-6.5z", "#6fb7e8")}</g>`,
  },
  waiting: { eyes: "aside", mouth: line("M27 46.5h10") },
  celebrating: {
    eyes: "happy",
    mouth: shape("M25 43h14q-1 8-7 8t-7-8z", INK) + `<ellipse cx="32" cy="48.5" rx="3" ry="1.8" fill="#e2697a"/>`,
    hat: PARTY_HAT,
  },
};

/**
 * A member's face in a mood, as an SVG element's markup. `hat`, one of HATS, puts a theme's hat on
 * anyone.
 */
export const HAT_NAMES = Object.keys(HATS);

export function faceSvg(id, mood, { hat } = {}) {
  const look = LOOKS[id] ?? LOOKS.intake;
  const face = FACES[mood] ?? FACES.idle;
  const head = look.robot
    ? shape("M15 19h34v34h-34z", look.skin) + circle(13, 36, 2.5, "#8a94a6") + circle(51, 36, 2.5, "#8a94a6")
    : circle(32, 36, 18, look.skin);
  const headwear = face.hat ?? HATS[hat] ?? look.hat;
  return [
    `<svg viewBox="0 0 64 64" class="face-art" aria-hidden="true" focusable="false">`,
    head,
    headwear,
    look.extra ?? "",
    EYES[face.eyes],
    face.brows ? line(face.brows) : "",
    face.mouth,
    face.more ?? "",
    "</svg>",
  ].join("");
}
