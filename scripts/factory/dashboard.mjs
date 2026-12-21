#!/usr/bin/env node
// The factory's dashboard: its jobs, live, and the developer's answers to those that wait. An answer is
// a file in the job's folder; `job next` passes it on, so nothing here moves a job. From GitHub it only
// reads the pull requests that wait for their review.
//
//   node scripts/factory/dashboard.mjs        http://127.0.0.1:4700, or FACTORY_PORT
//
// It answers this machine only, as a job's folder quotes the issue and the code.
import { execFile } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import { dirname, join, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { config } from "./config.mjs";
import { hasEnvironment } from "./deployed.mjs";
import { total } from "./numbers.mjs";
import { ASKING, header, Refused, section } from "./pipeline.mjs";
import { pullIn, question as pullQuestion, unsent } from "./pull.mjs";
import { requirementsMap } from "./requirements.mjs";
import { ANSWER, allJobs, loadJob, main, REPO, readerOf, writeWhole } from "./state.mjs";
import { allTexts, textSummary } from "./texts.mjs";

const PORT = Number(process.env.FACTORY_PORT) || 4700;
const PULLS_MS = 60_000;
const HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`];
const LONGEST_ANSWER = 20_000;
const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = {
  "/": ["dashboard/index.html", "text/html"],
  "/style.css": ["dashboard/style.css", "text/css"],
  "/app.js": ["dashboard/app.js", "text/javascript"],
  "/markdown.js": ["dashboard/markdown.js", "text/javascript"],
  "/diff.js": ["dashboard/diff.js", "text/javascript"],
  "/texts.js": ["dashboard/texts.js", "text/javascript"],
  "/requirements.js": ["dashboard/requirements.js", "text/javascript"],
  "/dom.js": ["dashboard/dom.js", "text/javascript"],
  // The colours, sizes and type the page is drawn with; a project may restyle it here.
  "/tokens.css": ["dashboard/tokens.css", "text/css"],
};
const VERDICTS = ["INTAKE", "PLAN", "BUILD", "GATE", "VERDICT", "HANDOVER", "TEST"];

const verdictOf = (text) => {
  const fields = header(text ?? "");
  return VERDICTS.map((key) => fields[key]).find(Boolean) ?? null;
};

/** What a waiting job needs a person to read, in the words of the agent that stopped it. */
function question(job, read) {
  if (job.stage === "needs-info") return section(read("intake.md") ?? "", "Questions");
  if (job.stage !== "needs-human") return null;
  if (job.merge) return section(read("test.md") ?? "", "For the developer");
  const round = `round-${job.round}`;
  return (
    section(read(`${round}/handover.md`) ?? "", "For the developer") ??
    section(read(`${round}/build.md`) ?? "", "Blocked") ??
    section(read("plan.md") ?? "", "Blocked")
  );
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
  return {
    ...{ issue, title, issueUrl, stage, round, roundLimit, why, url, risk, branch, history },
    bugs,
    conflicts: asked?.conflicts ?? false,
    comments: stage === "handed-over" ? unsent(job, read, asked?.comments ?? []) : [],
    test: verdictOf(read("test.md")),
    question: question(job, read),
    answer: ASKING.has(stage) ? read(ANSWER) : null,
    tokens: job.tokens?.length > 0 ? total(job.tokens) : null,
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

/** Answers a GET as { status, type, body }. */
export function respond(path) {
  const json = (value) => ({ status: 200, type: "application/json", body: JSON.stringify(value) });
  const missing = { status: 404, type: "text/plain", body: "Not found" };
  if (PAGE[path]) {
    const [file, type] = PAGE[path];
    return { status: 200, type, body: readFileSync(join(HERE, file), "utf8") };
  }
  if (path === "/api/factory") {
    const { name, labels, requireReady } = config();
    return json({ name, labels, requireReady, testEnvironment: hasEnvironment() });
  }
  if (path === "/api/jobs") return json(allJobs().map((job) => summary(job)));
  if (path === "/api/texts") return json(allTexts().map(textSummary));
  if (path === "/api/requirements") return json(requirementsMap());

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

/** Keeps the developer's words for the job, replacing an answer that was not passed on yet. */
export function answer(issue, words) {
  const plain = (status, body) => ({ status, type: "text/plain", body });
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

async function handle(request) {
  if (!allowed(request)) return { status: 403, type: "text/plain", body: "Forbidden" };
  const path = decodeURI(new URL(request.url, "http://localhost").pathname);
  if (request.method === "GET") return respond(path);
  const issue = /^\/api\/jobs\/(\d+)\/answer$/.exec(path)?.[1];
  return issue
    ? answer(issue, await textOf(request))
    : { status: 404, type: "text/plain", body: "Not found" };
}

function serve() {
  const server = createServer(async (request, response) => {
    const { status, type, body } = await handle(request).catch((error) => {
      console.error(error);
      return { status: 500, type: "text/plain", body: "The dashboard failed. See its output." };
    });
    response.writeHead(status, {
      "Content-Type": `${type}; charset=utf-8`,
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
    console.log(`Factory dashboard: http://${HOSTS[0]}`);
    readPulls();
    setInterval(readPulls, PULLS_MS);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main(serve);
