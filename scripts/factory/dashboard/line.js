// Where each job stands on the line, for the board and for the themes that draw a factory floor.
// Nothing here touches the page, so the factory's tests read it too.

/** The stations a job passes, in order. */
export const STATIONS = [
  ...["intake", "plan", "build", "gate", "review", "verify", "hand-over"],
  ...["merged", "test"],
];
/** The station a job waits to enter, when that is not for the factory to do. */
export const NEXT = { "handed-over": "merged", merged: "test" };
export const ASKING = ["needs-info", "needs-design", "needs-human"];
export const FINISHED = ["delivered", "dropped"];

/** The station a job stands at: where it works, or the last one it reached. */
export const stationOf = (job) =>
  ASKING.includes(job.stage) || job.stage === "paused"
    ? (job.history.findLast(({ stage }) => STATIONS.includes(stage))?.stage ?? "intake")
    : job.stage;

export const isRunning = (job) =>
  (STATIONS.includes(job.stage) && !NEXT[job.stage]) || job.stage === "analysis";

export const lastMove = (job) => Date.parse(job.history.at(-1).at);

// ---- The floor ---------------------------------------------------------------------------------

/** The stops a themed floor draws, left to right: the stations, then where finished jobs end. */
export const STOPS = [
  ...["intake", "plan", "build", "gate", "review", "verify", "hand-over"],
  ...["merged", "test", "done"],
];
const STOP_OF = { "handed-over": "hand-over", analysis: "done", delivered: "done", dropped: "done" };

export const stopOf = (job) => {
  const station = stationOf(job);
  return STOP_OF[station] ?? station;
};

/**
 * The lane a job takes at its stop: on the belt; set aside while it waits on the developer; shipped;
 * or scrapped.
 */
export function laneOf(job) {
  if (ASKING.includes(job.stage)) return "aside";
  if (job.stage === "dropped") return "scrap";
  if (job.stage === "delivered" || job.stage === "analysis") return "shipped";
  return "belt";
}

/** How many finished jobs a floor keeps in sight, by lane; the rest are counted. */
const KEPT = { shipped: 6, scrap: 3 };

/**
 * Every job's place on the floor: its stop, its lane, and its slot among the jobs that share both.
 * The longest there comes first; of finished jobs, the last to finish, and only the last few.
 */
export function placeJobs(jobs) {
  const groups = Map.groupBy(jobs, (job) => `${stopOf(job)} ${laneOf(job)}`);
  const placed = [];
  const hidden = { shipped: 0, scrap: 0 };
  for (const group of groups.values()) {
    const lane = laneOf(group[0]);
    const finished = lane in KEPT;
    let sorted = group.toSorted((a, b) =>
      finished ? lastMove(b) - lastMove(a) : lastMove(a) - lastMove(b),
    );
    if (finished && sorted.length > KEPT[lane]) {
      hidden[lane] += sorted.length - KEPT[lane];
      sorted = sorted.slice(0, KEPT[lane]);
    }
    sorted.forEach((job, slot) =>
      placed.push({
        job,
        stop: stopOf(job),
        lane,
        slot,
        count: sorted.length,
        working: isRunning(job),
        rework: job.round > 1 && ["build", "gate", "review", "verify"].includes(job.stage),
      }),
    );
  }
  return { placed, hidden };
}

/**
 * Each stop's lamp: `alarm` when a job there waits on the developer, `work` when one is worked on,
 * `wait` when one waits on someone else (a review of its pull request, a deployment), else `off`.
 */
export function lamps(jobs) {
  const rank = { off: 0, wait: 1, work: 2, alarm: 3 };
  const lamp = Object.fromEntries(STOPS.map((stop) => [stop, "off"]));
  for (const job of jobs) {
    let state = "off";
    if (ASKING.includes(job.stage)) state = "alarm";
    else if (isRunning(job)) state = "work";
    else if (NEXT[job.stage] || job.stage === "paused") state = "wait";
    const stop = stopOf(job);
    if (rank[state] > rank[lamp[stop]]) lamp[stop] = state;
  }
  return lamp;
}

/** The last verdict the gate gave a job that stands at it or just left it, or null. */
export function gateVerdict(jobs) {
  const atGate = jobs.filter((job) => ["gate", "review"].includes(stationOf(job)));
  const last = atGate.toSorted((a, b) => lastMove(b) - lastMove(a))[0];
  return last?.rounds?.at(-1)?.gate ?? null;
}

/** The latest moves of every job, newest first, for a theme to tell. */
export function events(jobs, limit = 8) {
  return jobs
    .flatMap((job) =>
      job.history.map(({ stage, round, at }) => ({
        issue: job.issue,
        title: job.title,
        stage,
        round: round ?? 0,
        roundLimit: job.roundLimit,
        at,
      })),
    )
    .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))
    .slice(0, limit);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** What a floor's header counts. */
export function shift(jobs, now = Date.now()) {
  const tokens = jobs.reduce((sum, job) => sum + (job.tokens?.written ?? 0), 0);
  return {
    running: jobs.filter(isRunning).length,
    asking: jobs.filter((job) => ASKING.includes(job.stage)).length,
    toReview: jobs.filter((job) => job.stage === "handed-over").length,
    shipped: jobs.filter((job) => job.stage === "delivered" && now - lastMove(job) < DAY_MS).length,
    tokens,
  };
}

export const thousands = (count) =>
  count < 1_000_000 ? `${Math.round(count / 1000)}k` : `${(count / 1_000_000).toFixed(1)}M`;
