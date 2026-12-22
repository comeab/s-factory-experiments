// A factory floor: the line's stops left to right, a belt through them, and a crate per job that
// glides from stop to stop. A theme gives the art and the words; this draws the rest.
//
// The floor is drawn with lit-html, which keeps each crate's element from one answer of the
// dashboard to the next, so a crate that changes stop moves there instead of appearing there.
import { Directive, directive } from "/vendor/lit-html/directive.js";
import { html, noChange, nothing, render, svg } from "/vendor/lit-html/lit-html.js";
import { repeat } from "/vendor/lit-html/directives/repeat.js";
import { unsafeHTML } from "/vendor/lit-html/directives/unsafe-html.js";
import { crewMoods, MOOD_WORDS } from "../crew.js";
import { faceSvg } from "../faces.js";
import {
  ASKING,
  events,
  gateVerdict,
  lamps,
  placeJobs,
  shift,
  STOPS,
  thousands,
} from "../line.js";

export { html, nothing, svg };

/**
 * Sets an element's custom properties, as `<div ${vars({ "--x": "4px" })}>`. lit-html's own styleMap
 * writes a style attribute on its first render, which the dashboard's Content-Security-Policy refuses;
 * setting each property through the element's style object is allowed.
 */
export const vars = directive(
  class extends Directive {
    render() {
      return noChange;
    }
    update(part, [values]) {
      for (const [name, value] of Object.entries(values)) part.element.style.setProperty(name, value);
      return noChange;
    }
  },
);

// The floor's measures, in CSS pixels.
export const STOP_W = 156;
export const ART_H = 144;
const PAD = 24;
const SIGN_H = 26;
const BELT_Y = SIGN_H + ART_H;
const CRATE_W = 46;
const CRATE_H = 34;
const RETURN_Y = BELT_Y + 40;
const ASIDE_Y = BELT_Y + 72;
const FLOOR_H = ASIDE_Y + CRATE_H + 26;
const FLOOR_W = PAD * 2 + STOPS.length * STOP_W;

/** The measures, for floor.css. */
const MEASURES = Object.fromEntries(
  Object.entries({
    "floor-w": FLOOR_W,
    "floor-h": FLOOR_H,
    "belt-y": BELT_Y,
    "return-y": RETURN_Y,
    "aside-y": ASIDE_Y,
    "stop-w": STOP_W,
    "art-h": ART_H,
    "sign-h": SIGN_H,
    pad: PAD,
    "crate-w": CRATE_W,
    "crate-h": CRATE_H,
  }).map(([name, value]) => [`--${name}`, `${value}px`]),
);

const leftOf = (stop) => PAD + STOPS.indexOf(stop) * STOP_W;
const px = (value) => `${Math.round(value)}px`;

/** Where a crate sits on the floor. */
function spot({ stop, lane, slot, count }) {
  const left = leftOf(stop);
  if (lane === "shipped") {
    const row = Math.floor(slot / 3);
    return { x: left + 10 + (slot % 3) * (CRATE_W + 2), y: BELT_Y - CRATE_H - row * (CRATE_H + 2) };
  }
  if (lane === "scrap") return { x: left + 62 + slot * 16, y: ASIDE_Y + 8 };
  const spread = count > 1 ? Math.min(CRATE_W + 6, (STOP_W - CRATE_W - 16) / (count - 1)) : 0;
  const x = count > 1 ? left + 8 + slot * spread : left + (STOP_W - CRATE_W) / 2;
  return { x, y: lane === "aside" ? ASIDE_Y : BELT_Y - CRATE_H };
}

/** What a crate says to a screen reader: the job, where it is, and whose move it is. */
export function said(job, stop, copy) {
  const where = copy.stops[stop];
  const round = job.round > 0 && !["delivered", "dropped"].includes(job.stage)
    ? `, round ${job.round} of ${job.roundLimit}`
    : "";
  const whose = {
    "needs-info": "waiting on your answer",
    "needs-human": "stopped, needs you",
    "needs-design": "its design waits for your approval",
    paused: "paused by you",
    "handed-over": "pull request ready for review",
    merged: job.served ? "deployed, ready to test" : "merged, waits for the deployment",
    delivered: "delivered",
    dropped: "dropped",
    analysis: "looking back",
  }[job.stage] ?? "being worked on";
  return `#${job.issue} ${job.title}: ${where}${round}, ${whose}`;
}

function crate(place, copy) {
  const { job, stop, lane, slot, working, rework } = place;
  const { x, y } = spot(place);
  const classes = [
    "crate",
    `lane-${lane}`,
    `stage-${job.stage}`,
    working ? "working" : "",
    rework ? "rework" : "",
    job.conflicts ? "conflicts" : "",
  ].join(" ");
  return html`<li
    class=${classes}
    ${vars({ "--x": px(x), "--y": px(y), "--z": String(10 + slot) })}
  >
    <a href="#${job.issue}" aria-label=${said(job, stop, copy)}>
      <span class="box" aria-hidden="true"><span class="number">#${job.issue}</span></span>
      ${job.round > 1 && lane === "belt"
        ? html`<span class="stamp" aria-hidden="true">${copy.round(job.round, job.roundLimit)}</span>`
        : nothing}
      ${ASKING.includes(job.stage)
        ? html`<span class="bubble" aria-hidden="true">${job.stage === "needs-human" ? "!" : "?"}</span>`
        : nothing}
      <span class="tip" aria-hidden="true">#${job.issue} ${job.title}</span>
    </a>
  </li>`;
}

function face(id, mood, hat, { x, y, size }) {
  return html`<span
    class="worker face ${mood}"
    title="${MOOD_WORDS[mood]}"
    ${vars({ "--wx": px(x), "--wy": px(y), "--ws": px(size) })}
    >${unsafeHTML(faceSvg(id, mood, { hat }))}</span
  >`;
}

function station(stop, theme, context) {
  const { lamp, moods } = context;
  const here = context.at[stop];
  const workers = theme.workers[stop] ?? [];
  return html`<div
    class="station ${stop} lamp-${lamp[stop]} ${here.working ? "busy" : ""} ${here.caught ? "caught" : ""}"
    ${vars({ "--left": px(leftOf(stop)) })}
    aria-hidden="true"
  >
    <p class="sign"><span class="lamp"></span>${theme.copy.stops[stop]}</p>
    <svg class="art" viewBox="0 0 ${STOP_W} ${ART_H}" focusable="false">
      ${theme.art(stop, { ...context, ...here })}
    </svg>
    ${workers.map((spotOf) => face(spotOf.id, moods[spotOf.id].mood, context.hat, spotOf))}
  </div>`;
}

/** What each stop has on it now, for the art to show. */
function stopsNow(jobs, placed) {
  return Object.fromEntries(
    STOPS.map((stop) => {
      const here = placed.filter((place) => place.stop === stop);
      return [
        stop,
        {
          working: here.some((place) => place.working),
          caught: here.some(({ job }) => job.stage === "needs-human"),
          asking: here.some(({ job }) => ["needs-info", "needs-design"].includes(job.stage)),
          aside: here.some((place) => place.lane === "aside"),
          count: here.length,
        },
      ];
    }),
  );
}

export function stats(jobs, now, copy) {
  const counts = shift(jobs, now);
  const figures = [
    ["running", counts.running],
    ["asking", counts.asking],
    ["toReview", counts.toReview],
    ["shipped", counts.shipped],
    ["tokens", thousands(counts.tokens)],
  ];
  return html`<dl class="shift">
    ${figures.map(
      ([key, figure]) =>
        html`<div class="figure ${key} ${key === "asking" && counts.asking > 0 ? "alarm" : ""}">
          <dt>${copy.stats[key]}</dt>
          <dd>${figure}</dd>
        </div>`,
    )}
  </dl>`;
}

export function ticker(jobs, theme) {
  const told = events(jobs, 10).map((event) => theme.say(event));
  if (told.length === 0) told.push(theme.copy.quiet);
  const items = (hidden) =>
    html`<ol class="run" aria-hidden=${hidden ? "true" : nothing}>
      ${told.map((line) => html`<li>${line}</li>`)}
    </ol>`;
  return html`<section class="ticker" aria-label=${theme.copy.log}>
    <h2>${theme.copy.log}</h2>
    <div class="window">${items(false)}${items(true)}</div>
  </section>`;
}

/** A theme's `say`, from a phrase for each stage: `(issue, round, roundLimit) => words`. */
export const sayFrom =
  (phrases) =>
  ({ issue, stage, round, roundLimit }) =>
    (phrases[stage] ?? ((n) => `#${n}: ${stage}.`))(issue, round, roundLimit);

/** A floor for a theme: { update(host, { jobs, now }), tray } as the dashboard asks of a scene. */
export function floor(theme) {
  return {
    tray: theme.copy.tray,
    update(host, { jobs, now, look }) {
      const { placed: unordered, hidden } = placeJobs(jobs);
      // In a fixed order, so no crate's element is moved, which would stop it gliding.
      const placed = unordered.toSorted((a, b) => a.job.issue - b.job.issue);
      const context = {
        jobs,
        now,
        hat: look?.hat,
        lamp: lamps(jobs),
        moods: crewMoods(jobs, now),
        gate: gateVerdict(jobs),
        testing: jobs.some((job) => job.stage === "test"),
        served: jobs.some((job) => job.stage === "merged" && job.served),
        rework: placed.some((place) => place.rework),
        at: stopsNow(jobs, placed),
      };
      const running = placed.some((place) => place.working);
      const asideStops = STOPS.filter((stop) => context.at[stop].aside);
      render(
        html`<section class="scene ${running ? "running" : "still"}" aria-label=${theme.copy.name}>
          ${theme.top ? theme.top(context) : nothing}
          ${stats(jobs, now, theme.copy)}
          <div class="floor-scroll" role="region" aria-label=${theme.copy.floor} tabindex="0">
            <div class="floor" ${vars(MEASURES)}>
              <div class="stations">
                ${STOPS.map((stop) => station(stop, theme, context))}
              </div>
              <div class="belt" aria-hidden="true"></div>
              <div
                class="return ${context.rework ? "busy" : ""}"
                ${vars({ "--from": px(leftOf("build") + 24), "--to": px(leftOf("review") + STOP_W - 24) })}
                aria-hidden="true"
              >
                <span>${theme.copy.rework}</span>
              </div>
              ${asideStops.map(
                (stop) =>
                  html`<div class="pallet" ${vars({ "--left": px(leftOf(stop)) })} aria-hidden="true">
                    <span>${theme.copy.aside}</span>
                  </div>`,
              )}
              <div class="scrap-bin" ${vars({ "--left": px(leftOf("done")) })} aria-hidden="true">
                <span>${theme.copy.scrap}${hidden.scrap > 0 ? ` +${hidden.scrap}` : ""}</span>
              </div>
              ${hidden.shipped > 0
                ? html`<p class="more-shipped" ${vars({ "--left": px(leftOf("done")) })}>
                    ${theme.copy.moreShipped(hidden.shipped)}
                  </p>`
                : nothing}
              <ol class="crates" aria-label=${theme.copy.crates}>
                ${repeat(
                  placed,
                  (place) => place.job.issue,
                  (place) => crate(place, theme.copy),
                )}
              </ol>
            </div>
          </div>
          ${ticker(jobs, theme)}
        </section>`,
        host,
      );
    },
  };
}
