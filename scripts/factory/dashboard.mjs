#!/usr/bin/env node
// The factory's dashboard: its jobs, live, and the developer's answers to those that wait. An answer is
// a file in the job's folder, and so is a request to pause, resume, run again or drop a job; `job next`
// carries them out, so nothing here moves a job. A running job shows what its agents are doing, from
// the transcripts Claude Code keeps of them. From GitHub it only
// reads the pull requests that wait for their review.
//
//   node scripts/factory/dashboard.mjs        http://127.0.0.1:4700, or FACTORY_PORT
//   FACTORY_DEMO=1 node scripts/factory/dashboard.mjs   made-up jobs, to see the themes
//
// It answers this machine only, as a job's folder quotes the issue and the code.
import { execFile } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, extname, join, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { activityOf } from "./activity.mjs";
import { brief, hasBrief } from "./brief.mjs";
import { config } from "./config.mjs";
import { hasEnvironment } from "./deployed.mjs";
import { demoDesign, demoFolder, demoHistory, demoJobs, demoLessons } from "./demo.mjs";
import { driftOf } from "./design.mjs";
import { knowledge } from "./knowledge.mjs";
import { byStage, total, trends } from "./numbers.mjs";
import { ASKING, controlsFor, header, Refused, section, stoppedIn } from "./pipeline.mjs";
import { pullIn, question as pullQuestion, unsent } from "./pull.mjs";
import { requirementsMap } from "./requirements.mjs";
import {
  ANSWER,
  allJobs,
  branchOf,
  designsOf,
  loadJob,
  main,
  REPO,
  REQUEST,
  readerOf,
  retire,
  writeWhole,
} from "./state.mjs";
import { allTexts, textSummary } from "./texts.mjs";

const PORT = Number(process.env.FACTORY_PORT) || 4700;
const PULLS_MS = 60_000;
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const LONGEST_ANSWER = 20_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const DEMO = Boolean(process.env.FACTORY_DEMO);
// The page is the files of dashboard/: its colours, sizes and type in tokens.css, which a project may
// restyle, and its themes in themes/ and scenes/.
const PAGE = join(HERE, "dashboard");
const TYPES = {
  ".html": "text/html",
  ".css": "text/css",
  ".js": "text/javascript",
  ".woff2": "font/woff2",
};
// The installed packages the page loads, at /vendor/<package>/<file>: the themes' scenes are drawn
// with lit-html, and their type comes from Fontsource.
const VENDOR = [
  "lit-html",
  ...["limelight", "saira-stencil-one", "caveat", "share-tech-mono", "racing-sans-one"],
  ...["press-start-2p", "special-elite", "cinzel"],
].map((name) => (name === "lit-html" ? name : `@fontsource/${name}`));
const VERDICTS = ["INTAKE", "PLAN", "BUILD", "GATE", "VERDICT", "HANDOVER", "TEST"];

const verdictOf = (text) => {
  const fields = header(text ?? "");
  return VERDICTS.map((key) => fields[key]).find(Boolean) ?? null;
};

/** Where the agent that stopped a job asks the developer: [file, section], most recent first. */
function askedWhere(job) {
  if (job.stage === "needs-info") return [["intake.md", "Questions"]];
  if (job.stage !== "needs-human") return [];
  if (job.merge) return [["test.md", "For the developer"]];
  const round = `round-${job.round}`;
  return [
    [`${round}/handover.md`, "For the developer"],
    [`${round}/build.md`, "Blocked"],
    ["plan.md", "Blocked"],
  ];
}

/**
 * What a waiting job needs a person to read, in the words of the agent that stopped it, the file it
 * is in, and the issue's own text to answer it by.
 */
function question(job, read) {
  for (const [file, heading] of askedWhere(job)) {
    const text = section(read(file) ?? "", heading);
    if (text) return { text, file, issue: section(read("issue.md") ?? "", "Body") };
  }
  return null;
}

/** What GitHub says of each pull request, by its address. */
const pulls = new Map();

/** Asks GitHub about the pull requests that wait for a review. Offline, the last answer stands. */
function readPulls() {
  for (const { stage, url } of allJobs()) {
    if (stage !== "handed-over" || !url || pulls.get(url)?.state === "MERGED") continue;
    execFile("gh", pullQuestion(url), { cwd: REPO }, (error, answer) => {
      if (error) return;
      pulls.set(url, pullIn(JSON.parse(answer)));
      if (pulls.get(url).state === "MERGED") readEnvironment();
    });
  }
  readEnvironment();
}

/** The commit the test environment runs, and the merges of jobs it has in it. */
let environment = { commit: null, has: [] };

/** A job's merge, from its folder or, before a run moves it, from GitHub. */
const mergeOf = (job) => (job.stage === "merged" ? job.merge : (pulls.get(job.url)?.merge ?? null));

/**
 * Asks the test environment whether it runs the merged jobs, in a process of its own. Once it runs a
 * merge, that one is not asked again. One that does not answer leaves the last answer standing.
 */
function readEnvironment() {
  if (!hasEnvironment()) return;
  const merges = allJobs()
    .filter(({ stage }) => stage === "merged" || stage === "handed-over")
    .map(mergeOf)
    .filter((merge) => merge && !environment.has.includes(merge));
  if (merges.length === 0) return;
  const script = join(HERE, "deployed.mjs");
  execFile(
    process.execPath,
    [script, ...merges],
    { cwd: REPO, timeout: 120_000 },
    (error, answer) => {
      if (error) return;
      const { commit, has } = JSON.parse(answer);
      if (has.length > 0) environment = { commit, has: [...environment.has, ...has] };
    },
  );
}

/**
 * A job as the board shows it: its state, and the verdicts of each round. A merge, or a pull request
 * that was closed, shows here at once, though the job itself moves with the next `job queue` or `job wait`.
 */
export function summary(job, pull = pulls.get(job.url)) {
  const read = readerOf(job);
  const rounds = Array.from({ length: job.round }, (_, index) => {
    const folder = `round-${index + 1}`;
    const reviews = Object.keys(job.reviewers ?? {}).map((name) => [
      name,
      verdictOf(read(`${folder}/review-${name}.md`)),
    ]);
    return {
      gate: verdictOf(read(`${folder}/checks.md`)),
      reviews: Object.fromEntries(reviews),
      verify: verdictOf(read(`${folder}/handover.md`)),
    };
  });
  const { issue, title, issueUrl, round, roundLimit, url, risk, branch, bugs = [] } = job;
  const asked = job.stage === "handed-over" ? pull : null;
  const merged = asked?.state === "MERGED";
  const closed = asked?.state === "CLOSED";
  const stage = (merged && "merged") || (closed && "dropped") || job.stage;
  const why = closed ? "its pull request was closed without a merge" : job.why;
  const history = merged ? [...job.history, { stage, round, at: pull.mergedAt }] : job.history;
  const merge = stage === "merged" ? (job.merge ?? pull?.merge) : null;
  const waiting = question(job, read);
  return {
    ...{ issue, title, issueUrl, stage, round, roundLimit, why, url, risk, branch, history },
    bugs,
    conflicts: asked?.conflicts ?? false,
    comments: stage === "handed-over" ? unsent(job, read, asked?.comments ?? []) : [],
    test: verdictOf(read("test.md")),
    question: waiting?.text ?? null,
    context: waiting ? { file: waiting.file, issue: waiting.issue } : null,
    answer: ASKING.has(stage) ? read(ANSWER) : null,
    // What the developer may ask of it, what they asked that waits to be carried out, and the stage
    // a paused job goes back to or a stopped one runs again.
    controls: stage === job.stage ? controlsFor(job) : [],
    request: requested(read),
    again: job.resume ?? stoppedIn(job),
    tokens: job.tokens?.length > 0 ? total(job.tokens) : null,
    stages: byStage(job),
    // What its agents are doing in the stage it is in, while it runs.
    activity: activityOf(job, { roots: [REPO] }),
    // A merge the test environment runs, which the next run tests.
    served: job.served ?? (merge && environment.has.includes(merge) ? environment.commit : null),
    rounds,
  };
}

/** The files agents and scripts left in a job's folder, oldest first as the pipeline writes them. */
export function filesOf(job) {
  const order = [
    "issue",
    "freshness",
    "intake",
    "reproduction",
    "plan",
    "feedback",
    "answer",
    "pr",
    "numbers",
    "comments",
    "test",
    "bug",
    "performance",
    "build",
    "checks",
    "review",
    "handover",
  ];
  const rank = (path) => {
    const name = path.split("/").at(-1);
    const index = order.findIndex((start) => name.startsWith(start));
    return name.endsWith(".log") ? order.indexOf("checks") + 0.5 : index;
  };
  return readdirSync(job.folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(md|log|patch)$/.test(entry.name))
    .map((entry) => relative(job.folder, join(entry.parentPath, entry.name)))
    .sort((a, b) => {
      const [left, right] = [a, b].map((path) => (path.includes("/") ? dirname(path) : ""));
      return left.localeCompare(right) || rank(a) - rank(b) || a.localeCompare(b);
    })
    .map((path) => ({
      path,
      verdict: path.endsWith(".md")
        ? verdictOf(readFileSync(join(job.folder, path), "utf8"))
        : null,
    }));
}

/** The files a job's branch changes, as [{ path, added, removed }], or null when Git cannot say. */
function changedFiles(job) {
  const branch = branchOf(job);
  if (!branch) return null;
  try {
    return branch
      .ask("diff", "--numstat", "--no-renames", ...branch.range)
      .trim()
      .split("\n")
      .filter(Boolean)
      .map((line) => {
        const [added, removed, path] = line.split("\t");
        const count = (value) => (value === "-" ? null : Number(value));
        return { path, added: count(added), removed: count(removed) };
      });
  } catch {
    return null;
  }
}

/** The checks the gate runs for these files, or none when the config cannot say. */
function checksOf(files) {
  try {
    return files ? config().checks(files.map(({ path }) => path)) : [];
  } catch {
    return [];
  }
}

/** A job's review brief, as Markdown, or null before anything was built. */
export function briefOf(job) {
  if (!hasBrief(job)) return null;
  const files = changedFiles(job);
  const tokens = job.tokens?.length > 0 ? total(job.tokens) : null;
  const here = !job.merge && existsSync(job.worktree);
  return brief(job, readerOf(job), { files, checks: checksOf(files), here, tokens, designs: designsOf(job) });
}

/**
 * A job's designs for the page: the planned one and, once something is built, the branch's, with the
 * drift between them; whether the developer reviews the design, why, and whether they approved it.
 */
export function designOf(job) {
  const { planned, built } = designsOf(job);
  return {
    planned,
    built,
    drift: planned && built ? driftOf(planned, built) : null,
    review: job.design === "review",
    why: job.designWhy ?? null,
    approved: Boolean(job.designApproved),
    // The decision record the plan drafted, which the developer approves with the design.
    record: readerOf(job)("adr.md"),
  };
}

/** A demo job's brief, from the files the demo makes up for it. */
function demoBrief(issue) {
  const job = demoJobs().find((one) => one.issue === Number(issue));
  const folder = demoFolder(Number(issue));
  if (!job || !folder) return null;
  const reviewers = Object.fromEntries(
    Object.keys(job.rounds.at(-1)?.reviews ?? {}).map((name) => [name, null]),
  );
  return brief({ ...job, reviewers, worktree: `.factory/worktrees/${issue}` }, folder.read, {
    files: folder.files,
    checks: checksOf(folder.files),
    here: true,
    tokens: job.tokens,
    designs: demoDesign(Number(issue)),
  });
}

/** The folder of an installed package, looked for as Node does: in node_modules up the tree. */
function packageFolder(name) {
  for (let folder = HERE; ; folder = dirname(folder)) {
    const candidate = join(folder, "node_modules", name);
    if (existsSync(candidate)) return candidate;
    if (dirname(folder) === folder) return null;
  }
}

/**
 * A file of the page or of a package it loads, as { status, type, body }, or null. Only a file of a
 * known type, inside its own folder and not hidden, is read.
 */
export function pageFile(path) {
  const vendor = /^\/vendor\/((?:@[\w.-]+\/)?[\w.-]+)\/(.+)$/.exec(path);
  const root = vendor ? VENDOR.includes(vendor[1]) && packageFolder(vendor[1]) : PAGE;
  const rest = vendor ? vendor[2] : path === "/" ? "index.html" : path.slice(1);
  const type = TYPES[extname(rest)];
  if (!root || !type || rest.split("/").some((part) => !part || part.startsWith("."))) return null;
  const file = join(root, rest);
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return null;
  const text = type.startsWith("text/");
  return { status: 200, type, body: text ? readFileSync(file, "utf8") : readFileSync(file) };
}

/** What the demo shows where the factory has no job: a note, and an empty map of requirements. */
const DEMO_FILE = "# A demo job\n\nThis job is made up, to show the dashboard's themes.\n";
function demoRequirements() {
  try {
    return requirementsMap();
  } catch {
    return { commit: null, proof: null, layers: [], documents: [], groups: [], items: [], sources: [] };
  }
}

/** Answers a GET as { status, type, body }. */
export function respond(path) {
  const json = (value) => ({ status: 200, type: "application/json", body: JSON.stringify(value) });
  const missing = { status: 404, type: "text/plain", body: "Not found" };
  const file = pageFile(path);
  if (file) return file;
  if (path === "/api/factory") {
    const { name, labels, requireReady, dashboard } = config();
    return json({ name, labels, requireReady, dashboard, testEnvironment: hasEnvironment() });
  }
  if (DEMO) {
    if (path === "/api/jobs") return json(demoJobs());
    if (path === "/api/texts") return json([]);
    if (path === "/api/requirements") return json(demoRequirements());
    if (path === "/api/numbers") return json({ demo: true, ...trends(demoHistory()) });
    const asked = /^\/api\/jobs\/(\d+)\/brief$/.exec(path);
    if (asked) {
      const text = demoBrief(asked[1]);
      return text ? { status: 200, type: "text/plain", body: text } : missing;
    }
    const drawn = /^\/api\/jobs\/(\d+)\/design$/.exec(path);
    if (drawn) {
      const design = demoDesign(Number(drawn[1]));
      return design ? json(design) : missing;
    }
    if (/^\/api\/jobs\/\d+\/files$/.test(path)) return json([{ path: "demo.md", verdict: null }]);
    if (/^\/api\/jobs\/\d+\/files\/demo\.md$/.test(path)) {
      return { status: 200, type: "text/plain", body: DEMO_FILE };
    }
  }
  if (path === "/api/jobs") return json(allJobs().map((job) => summary(job)));
  if (path === "/api/texts") return json(allTexts().map(textSummary));
  if (path === "/api/requirements") return json(requirementsMap());
  if (path === "/api/numbers") {
    const jobs = allJobs().map((job) => ({ ...job, rounds: summary(job).rounds }));
    return json({ demo: false, ...trends(jobs) });
  }

  const drawn = /^\/api\/jobs\/(\d+)\/design$/.exec(path);
  if (drawn) {
    try {
      return json(designOf(loadJob(drawn[1])));
    } catch (error) {
      if (error instanceof Refused) return missing;
      throw error;
    }
  }

  const wanted = /^\/api\/jobs\/(\d+)\/brief$/.exec(path);
  if (wanted) {
    try {
      const text = briefOf(loadJob(wanted[1]));
      return text ? { status: 200, type: "text/plain", body: text } : missing;
    } catch (error) {
      if (error instanceof Refused) return missing;
      throw error;
    }
  }
  const match = /^\/api\/jobs\/(\d+)\/files(?:\/(.+))?$/.exec(path);
  if (!match) return missing;
  try {
    const job = loadJob(match[1]);
    const files = filesOf(job);
    if (!match[2]) return json(files);
    // Only a file on the job's own list is read, so no path leads out of its folder.
    const file = files.find((one) => one.path === match[2]);
    return file
      ? { status: 200, type: "text/plain", body: readFileSync(join(job.folder, file.path), "utf8") }
      : missing;
  } catch (error) {
    if (error instanceof Refused) return missing;
    throw error;
  }
}

/** The request that waits for `job next`, or null. */
function requested(read) {
  try {
    return JSON.parse(read(REQUEST) ?? "null")?.action ?? null;
  } catch {
    return null;
  }
}

/**
 * Keeps what the developer asks of a job: pause, resume, retry or drop, or `cancel` for a request
 * not carried out yet. Only what the job allows now is kept.
 */
export function control(issue, asked) {
  const plain = (status, body) => ({ status, type: "text/plain", body });
  if (DEMO) return plain(409, "This is the demo: nothing is kept.");
  try {
    const job = loadJob(issue);
    if (asked === "cancel") {
      retire(job, REQUEST);
      return plain(200, "Cancelled");
    }
    if (!controlsFor(job).includes(asked)) {
      return plain(409, `The job is ${job.stage} now, and cannot be asked to ${asked}.`);
    }
    writeWhole(join(job.folder, REQUEST), `${JSON.stringify({ action: asked, at: new Date().toISOString() })}\n`);
    return plain(200, "Saved");
  } catch (error) {
    if (error instanceof Refused) return plain(404, "Not found");
    throw error;
  }
}

/** Keeps the developer's words for the job, replacing an answer that was not passed on yet. */
export function answer(issue, words) {
  const plain = (status, body) => ({ status, type: "text/plain", body });
  if (DEMO) return plain(409, "This is the demo: answers are not kept.");
  if (!words.trim()) return plain(400, "Write an answer first.");
  if (words.length > LONGEST_ANSWER) return plain(400, "The answer is too long.");
  try {
    const job = loadJob(issue);
    if (!ASKING.has(job.stage)) return plain(409, "The job no longer waits for an answer.");
    writeWhole(join(job.folder, ANSWER), `${words.trim()}\n`);
    return plain(200, "Saved");
  } catch (error) {
    if (error instanceof Refused) return plain(404, "Not found");
    throw error;
  }
}

/**
 * Whether a request may be answered. A page elsewhere that resolves its own name to this machine fails
 * on the host. One that posts here fails on the origin, which a browser always sends: an answer
 * instructs agents, so only the dashboard's own page gives one.
 */
export function allowed({ method, headers }) {
  if (!HOSTS.includes(headers.host)) return false;
  return method === "GET" || (method === "POST" && headers.origin === `http://${headers.host}`);
}

async function textOf(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    // Read to the end, but kept only up to what an answer can hold in UTF-8.
    if (size <= LONGEST_ANSWER * 4) chunks.push(chunk);
  }
  return size <= LONGEST_ANSWER * 4
    ? Buffer.concat(chunks).toString("utf8")
    : "x".repeat(LONGEST_ANSWER + 1);
}

/**
 * The lessons the analysts proposed and the log, at GET /api/lessons; a decision on one, at POST, as
 * JSON { which, decision, why }. It writes the lessons file of the main checkout, for the developer
 * to commit.
 */
export async function lessons(method, body = "") {
  const json = (value) => ({ status: 200, type: "application/json", body: JSON.stringify(value) });
  const plain = (status, text) => ({ status, type: "text/plain", body: text });
  if (DEMO) return method === "GET" ? json(await demoLessons()) : plain(409, "This is the demo: nothing is kept.");
  const path = knowledge().lessons;
  if (!path) return method === "GET" ? json({ path: null, pending: [], entries: [] }) : plain(404, "Not found");
  const { decideIn, pendingIn } = await import("./lessons.mjs");
  if (method === "GET") return json({ path, ...pendingIn() });
  try {
    const { which, decision, why } = JSON.parse(body || "{}");
    return plain(200, decideIn(String(which ?? ""), String(decision ?? ""), why ? String(why).trim() : null));
  } catch (error) {
    if (error instanceof Refused) return plain(409, error.message);
    if (error instanceof SyntaxError) return plain(400, "Not a decision.");
    throw error;
  }
}

async function handle(request) {
  if (!allowed(request)) return { status: 403, type: "text/plain", body: "Forbidden" };
  const path = decodeURI(new URL(request.url, "http://localhost").pathname);
  if (path === "/api/lessons") return lessons(request.method, request.method === "POST" ? await textOf(request) : "");
  if (request.method === "GET") return respond(path);
  const [, issue, kind] = /^\/api\/jobs\/(\d+)\/(answer|control)$/.exec(path) ?? [];
  if (kind === "answer") return answer(issue, await textOf(request));
  if (kind === "control") return control(issue, (await textOf(request)).trim());
  return { status: 404, type: "text/plain", body: "Not found" };
}

function serve() {
  const server = createServer(async (request, response) => {
    const { status, type, body } = await handle(request).catch((error) => {
      console.error(error);
      return { status: 500, type: "text/plain", body: "The dashboard failed. See its output." };
    });
    response.writeHead(status, {
      "Content-Type": type.startsWith("text/") || type.endsWith("json") ? `${type}; charset=utf-8` : type,
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'self'; img-src data:; frame-ancestors 'none'",
      "X-Content-Type-Options": "nosniff",
    });
    response.end(body);
  });
  server.on("error", (error) => {
    console.error(
      error.code === "EADDRINUSE"
        ? `factory: port ${PORT} is in use; the dashboard may already run at http://${HOSTS[0]}`
        : error,
    );
    process.exit(2);
  });
  server.listen(PORT, "127.0.0.1", () => {
    console.log(`Factory dashboard${DEMO ? " (demo)" : ""}: http://${HOSTS[0]}`);
    if (DEMO) return;
    readPulls();
    setInterval(readPulls, PULLS_MS);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(serve);
