// The dashboard's themes: where a floor puts each job, the crew's moods and faces, which theme a
// developer sees, and the files the dashboard serves for them.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { crewMoods, faceFor, moodOf } from "./dashboard/crew.js";
import { HAT_NAMES, faceSvg } from "./dashboard/faces.js";
import { lamps, placeJobs, shift, stopOf } from "./dashboard/line.js";
import { THEMES, chooseFaces, chooseTheme } from "./dashboard/themes.js";
import { crateBox, crateSize, crateSpots, nearness, PLAN, project, viewBox } from "./dashboard/scenes/iso.js";
import { pageFile } from "./dashboard.mjs";
import { demoJobs } from "./demo.mjs";

const NOW = Date.parse("2026-12-21T12:00:00Z");
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();

function job(issue, stage, more = {}) {
  return {
    issue,
    title: `Job ${issue}`,
    stage,
    round: 0,
    roundLimit: 3,
    rounds: [],
    history: [{ stage, round: 0, at: ago(5) }],
    ...more,
  };
}

test("a job that waits on the developer is set aside at the station where it stopped", () => {
  const asking = job(1, "needs-human", {
    history: [
      { stage: "build", at: ago(30) },
      { stage: "review", at: ago(20) },
      { stage: "needs-human", at: ago(10) },
    ],
  });
  const { placed } = placeJobs([asking]);
  assert.deepEqual(
    placed.map(({ stop, lane }) => [stop, lane]),
    [["review", "aside"]],
  );
  assert.equal(lamps([asking]).review, "alarm");
});

test("finished jobs go to the end of the floor, and only the latest stay in sight", () => {
  const delivered = Array.from({ length: 8 }, (_, n) =>
    job(10 + n, "delivered", { history: [{ stage: "delivered", at: ago(100 - n) }] }),
  );
  const { placed, hidden } = placeJobs([...delivered, job(30, "dropped")]);
  const shipped = placed.filter(({ lane }) => lane === "shipped");
  assert.equal(shipped.length, 6);
  assert.equal(hidden.shipped, 2);
  // The last to finish first.
  assert.equal(shipped.find(({ slot }) => slot === 0).job.issue, 17);
  assert.deepEqual(
    placed.filter(({ lane }) => lane === "scrap").map(({ stop }) => stop),
    ["done"],
  );
});

test("jobs that share a stop take slots in the order they came, and a pull request waits at the dock", () => {
  const first = job(5, "build", { history: [{ stage: "build", at: ago(9) }] });
  const second = job(4, "build", { history: [{ stage: "build", at: ago(2) }] });
  const { placed } = placeJobs([second, first, job(6, "handed-over")]);
  const at = (issue) => placed.find((place) => place.job.issue === issue);
  assert.deepEqual([at(5).slot, at(4).slot, at(5).count], [0, 1, 2]);
  assert.equal(stopOf(job(6, "handed-over")), "hand-over");
  assert.equal(lamps([job(6, "handed-over")])["hand-over"], "wait");
});

test("a reviewer's mood follows its own verdict, and the last round strains the builder", () => {
  const reviewing = job(2, "review", {
    round: 1,
    rounds: [{ gate: "PASS", reviews: { code: "CHANGES", architecture: "PASS", security: null } }],
  });
  assert.equal(moodOf(reviewing, "code", NOW), "stern");
  assert.equal(moodOf(reviewing, "architecture", NOW), "pleased");
  assert.equal(moodOf(reviewing, "security", NOW), "working");
  // Not asked to review this change.
  assert.equal(moodOf(reviewing, "interface", NOW), null);

  const lastRound = job(3, "build", { round: 3 });
  assert.equal(moodOf(lastRound, "builder", NOW), "stressed");
  assert.equal(moodOf(job(3, "build", { round: 1 }), "builder", NOW), "working");
});

test("the crew shows its most pressing mood, and idles without work", () => {
  const moods = crewMoods(
    [
      job(1, "needs-info", { history: [{ stage: "intake", at: ago(9) }, { stage: "needs-info", at: ago(5) }] }),
      job(2, "intake"),
      job(3, "delivered", { history: [{ stage: "delivered", at: ago(30) }] }),
    ],
    NOW,
  );
  assert.deepEqual(moods.intake, { mood: "puzzled", issue: 1 });
  assert.deepEqual(moods.analyst, { mood: "celebrating", issue: 3 });
  assert.deepEqual(moods.planner, { mood: "idle", issue: null });
  assert.deepEqual(faceFor(job(4, "handed-over"), NOW), { id: "courier", mood: "waiting" });
  assert.equal(faceFor(job(5, "dropped"), NOW), null);
});

test("every member has a face in every mood, and every theme's hat goes on anyone", () => {
  const ids = ["intake", "planner", "builder", "gate", "code", "architecture", "security"];
  const moods = ["idle", "working", "pleased", "stern", "puzzled", "stuck", "stressed", "waiting"];
  for (const id of [...ids, "interface", "verifier", "courier", "tester", "analyst"]) {
    for (const mood of [...moods, "celebrating"]) {
      const markup = faceSvg(id, mood);
      assert.match(markup, /^<svg [^>]*>.*<\/svg>$/s);
      assert.doesNotMatch(markup, /undefined|NaN/);
    }
  }
  for (const hat of HAT_NAMES) {
    const markup = faceSvg("code", "idle", { hat });
    assert.notEqual(markup, faceSvg("code", "idle"), hat);
    assert.doesNotMatch(markup, /undefined|NaN/, hat);
  }
  for (const theme of THEMES.filter((theme) => theme.hat)) assert.ok(HAT_NAMES.includes(theme.hat), theme.id);
});

test("the address wins over the browser's choice, which wins over the config", () => {
  assert.equal(chooseTheme(null, null, undefined), "classic");
  assert.equal(chooseTheme(null, "silent-picture", "assembly-line"), "silent-picture");
  assert.equal(chooseTheme("assembly-line", "silent-picture", "classic"), "assembly-line");
  // An unknown theme is passed over.
  assert.equal(chooseTheme("vaporwave", null, "assembly-line"), "assembly-line");
  assert.equal(chooseFaces(null, null, true), true);
  assert.equal(chooseFaces("off", "on", true), false);
  assert.equal(chooseFaces(null, null, undefined), false);
});

test("the shift counts what runs, what asks, and what shipped today", () => {
  const counts = shift(
    [
      job(1, "build", { tokens: { written: 2000 } }),
      job(2, "needs-info"),
      job(3, "delivered", { history: [{ stage: "delivered", at: ago(60) }] }),
      job(4, "delivered", { history: [{ stage: "delivered", at: ago(3000) }] }),
    ],
    NOW,
  );
  assert.deepEqual(counts, { running: 1, asking: 1, toReview: 0, shipped: 1, tokens: 2000 });
});

test("the demo's jobs all find a place on the floor, at any moment", () => {
  for (const step of [0, 7_000, 14_000, 60_000, 91_000]) {
    const jobs = demoJobs(NOW + step);
    const { placed, hidden } = placeJobs(jobs);
    assert.equal(placed.length + hidden.shipped + hidden.scrap, jobs.length);
  }
});

test("the isometric floor: a queue piles up, heavy jobs are larger, and every crate is in the picture", () => {
  const queue = [1, 2, 3, 4, 5].map((issue) =>
    job(issue, "review", { tokens: { written: issue === 5 ? 400_000 : 0 }, history: [{ stage: "review", at: ago(10 - issue) }] }),
  );
  const spots = crateSpots(placeJobs(queue).placed);
  assert.equal(crateSize(queue[0]), 22);
  assert.equal(crateSize(queue[4]), 32);
  // Three side by side on the belt; the fourth and fifth on top of the first two.
  const on = (issue) => spots.find((spot) => spot.place.job.issue === issue);
  assert.deepEqual([1, 2, 3].map((issue) => on(issue).z), [PLAN.beltTop, PLAN.beltTop, PLAN.beltTop]);
  assert.equal(on(4).x, on(1).x);
  assert.equal(on(4).z, PLAN.beltTop + on(1).size);
  assert.equal(on(5).level, 1);
  // What stands higher, or nearer, is drawn over what it hides.
  const box = viewBox();
  assert.ok(crateBox(on(4), box).order > crateBox(on(1), box).order);
  assert.ok(nearness(0, 100) > nearness(0, 0) && nearness(100, 0) > nearness(0, 0));
  assert.deepEqual(project(0, 0, 10), [0, -9]);

  // The pulled-off jobs stand in front of the belt, on their pallet.
  const asking = crateSpots(placeJobs([job(9, "needs-info", { history: [{ stage: "plan", at: ago(3) }, { stage: "needs-info", at: ago(2) }] })]).placed);
  assert.ok(asking[0].y >= PLAN.pallet[0] && asking[0].y + asking[0].size <= PLAN.pallet[1]);

  for (const step of [0, 30_000, 91_000]) {
    const { placed } = placeJobs(demoJobs(NOW + step));
    for (const spot of crateSpots(placed)) {
      const { left, top, width, height } = crateBox(spot, box);
      assert.ok(left >= 0 && top >= 0 && left + width <= box[2] && top + height <= box[3], `#${spot.place.job.issue}`);
    }
  }
});

test("the dashboard serves its own files and the packages it names, nothing else", (t) => {
  assert.equal(pageFile("/").type, "text/html");
  assert.equal(pageFile("/scenes/floor.js").type, "text/javascript");
  for (const path of [
    "/../dashboard.mjs",
    "/scenes/../../dashboard.mjs",
    "/.hidden.js",
    "/vendor/left-pad/index.js",
    "/vendor/lit-html/../../package.json",
    "/vendor/lit-html/package.json",
    "/line.mjs",
  ]) {
    assert.equal(pageFile(path), null, path);
  }
  if (!existsSync(new URL("../../node_modules/lit-html", import.meta.url))) {
    t.skip("the packages are not installed: npm install");
    return;
  }
  assert.equal(pageFile("/vendor/lit-html/lit-html.js").type, "text/javascript");
  const font = pageFile(
    "/vendor/@fontsource/limelight/files/limelight-latin-400-normal.woff2",
  );
  assert.equal(font.type, "font/woff2");
  assert.ok(Buffer.isBuffer(font.body));
});

test("every theme's scene, stylesheet, and the files its stylesheet asks for are served", (t) => {
  const packages = existsSync(new URL("../../node_modules/@fontsource", import.meta.url));
  for (const theme of THEMES.filter((theme) => theme.scene)) {
    assert.equal(pageFile(theme.scene)?.type, "text/javascript", theme.scene);
    const style = pageFile(theme.style);
    assert.equal(style?.type, "text/css", theme.style);
    const wanted = [...style.body.matchAll(/url\("([^"]+)"\)/g)].map((match) => match[1])
      .filter((path) => path.startsWith("/"));
    assert.ok(wanted.includes("/scenes/floor.css"), `${theme.id} paints the shared floor`);
    for (const path of wanted) {
      if (path.startsWith("/vendor/") && !packages) continue;
      assert.ok(pageFile(path), `${theme.id} asks for ${path}`);
    }
  }
  if (!packages) t.skip("the packages are not installed: npm install");
});
