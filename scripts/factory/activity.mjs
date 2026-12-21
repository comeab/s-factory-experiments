// What a running job's agents are doing now, step by step, read from the transcripts Claude Code keeps
// of them: the files they read and change, the commands they run, what they say. And whether one looks
// stuck: quiet for minutes, doing the same step again and again, or failing step after step.
//
// The transcripts are Claude Code's own format and may change: whatever cannot be read is left out.
import { existsSync, readFileSync, statSync } from "node:fs";
import { FINISHED, WAITING } from "./pipeline.mjs";
import { transcripts, usageIn } from "./tokens.mjs";

/** How long an agent may go without a step before the dashboard says so. */
export const QUIET_MS = 5 * 60_000;
/** The steps shown of each agent, the latest. */
export const SHOWN = 12;
/** A step seen this many times among an agent's last eight is a loop. */
const REPEATS = 3;

const KINDS = {
  Read: "read",
  Grep: "search",
  Glob: "search",
  Bash: "run",
  Edit: "edit",
  MultiEdit: "edit",
  NotebookEdit: "edit",
  Write: "write",
  WebFetch: "fetch",
  WebSearch: "search",
};

/** One line of at most `size` characters. */
export function short(text, size = 160) {
  const line = String(text ?? "")
    .replace(/\s+/g, " ")
    .trim();
  return line.length > size ? `${line.slice(0, size - 1)}…` : line;
}

/** A path from the first of `roots` it is in, rather than from /. */
const placeIn = (roots) => (path) => {
  const root = roots.find((one) => one && String(path).startsWith(`${one}/`));
  return root ? String(path).slice(root.length + 1) : String(path ?? "");
};

/** What a tool call does, in a few words. */
function describe(name, input = {}, where) {
  if (input.file_path) return where(input.file_path);
  if (input.notebook_path) return where(input.notebook_path);
  if (name === "Bash") return short(input.command, 200);
  if (name === "Grep") return short(`"${input.pattern}"${input.path ? ` in ${where(input.path)}` : ""}`);
  if (name === "Glob") return short(input.pattern);
  if (name === "WebFetch") return short(input.url);
  if (name === "WebSearch") return short(input.query);
  return short(`${name} ${JSON.stringify(input)}`, 120);
}

const textOf = (content) =>
  typeof content === "string"
    ? content
    : (content ?? []).map((block) => (block.type === "text" ? block.text : "")).join(" ");

/**
 * The steps of one agent's transcript, oldest first: { at, kind, text, running, error }. `kind` is
 * read, search, run, edit, write, fetch, use, or say for what it wrote. Also when it started and last
 * wrote, and whether it has finished.
 */
export function stepsIn(transcript, roots = []) {
  const where = placeIn(roots);
  const steps = [];
  const calls = new Map();
  let started = null;
  let updated = null;
  let finished = false;
  for (const line of transcript.split("\n")) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue; // empty, or still being written
    }
    const { type, message, timestamp: at } = entry ?? {};
    if (!message || !["assistant", "user"].includes(type)) continue;
    started ??= at ?? null;
    updated = at ?? updated;
    if (type === "assistant") {
      finished = message.stop_reason === "end_turn";
      for (const block of Array.isArray(message.content) ? message.content : []) {
        if (block.type === "text" && block.text?.trim()) {
          steps.push({ at, kind: "say", text: short(block.text, 400), running: false, error: null });
        }
        if (block.type === "tool_use") {
          const step = {
            at,
            kind: KINDS[block.name] ?? "use",
            text: describe(block.name, block.input, where),
            running: true,
            error: null,
          };
          calls.set(block.id, step);
          steps.push(step);
        }
      }
    } else if (Array.isArray(message.content)) {
      for (const block of message.content) {
        const step = block.type === "tool_result" ? calls.get(block.tool_use_id) : null;
        if (!step) continue;
        step.running = false;
        if (block.is_error) step.error = short(textOf(block.content), 200) || "it failed";
      }
    }
  }
  if (finished) for (const step of steps) step.running = false;
  return { started, updated, finished, steps };
}

const minutesOf = (ms) => Math.max(1, Math.round(ms / 60_000));

/**
 * Why an agent looks stuck, or null: { kind, text }, where kind is slow (one step has run for
 * minutes), quiet (no step for minutes), repeats or failing.
 */
export function signalOf({ finished, updated, steps }, now = Date.now()) {
  if (finished) return null;
  const quiet = updated ? now - Date.parse(updated) : 0;
  const last = steps.at(-1);
  if (quiet > QUIET_MS && last?.running) {
    return {
      kind: "slow",
      text: `Its last step has run for ${minutesOf(quiet)} min: a long command, or one that waits for input.`,
    };
  }
  if (quiet > QUIET_MS) {
    return { kind: "quiet", text: `No step for ${minutesOf(quiet)} min: it may be stuck, or its session closed.` };
  }
  const calls = steps.filter((step) => step.kind !== "say").slice(-8);
  const seen = Map.groupBy(calls, (step) => `${step.kind} ${step.text}`);
  const [same] = [...seen.values()].sort((a, b) => b.length - a.length);
  if (same?.length >= REPEATS) {
    return {
      kind: "repeats",
      text: `It did the same step ${same.length} times in its last ${calls.length}: ${same[0].text}`,
    };
  }
  const failed = calls.slice(-5).filter((step) => step.error).length;
  if (failed >= 3) return { kind: "failing", text: `${failed} of its last 5 steps failed.` };
  return null;
}

// A transcript is read again only when it changed.
const read = new Map();
function agentIn(path, folder, roots) {
  const { mtimeMs, size } = statSync(path);
  const known = read.get(path);
  if (known && known.mtimeMs === mtimeMs && known.size === size && known.folder === folder) {
    return known.agent;
  }
  const text = readFileSync(path, "utf8");
  const meta = path.replace(/\.jsonl$/, ".meta.json");
  const type = existsSync(meta) ? JSON.parse(readFileSync(meta, "utf8")).agentType : undefined;
  const usage = usageIn(text, folder, type);
  const agent = usage ? { agent: usage.agent, round: usage.round, ...stepsIn(text, roots) } : null;
  read.set(path, { mtimeMs, size, folder, agent });
  return agent;
}

/**
 * The agents a running job has in its current stage, each with its latest steps, how many it took,
 * and why it looks stuck, if it does. Empty for a job that waits or is finished, or when the
 * transcripts cannot be read.
 */
export function activityOf(job, { now = Date.now(), roots = [] } = {}) {
  if (WAITING.has(job.stage) || FINISHED.has(job.stage) || !job.history?.length) return [];
  const since = Date.parse(job.history.at(-1).at);
  try {
    return transcripts()
      .filter((path) => statSync(path).mtimeMs >= since)
      .map((path) => agentIn(path, job.folder, [job.worktree, ...roots]))
      .filter((agent) => agent && Date.parse(agent.started) >= since - 60_000)
      .sort((a, b) => Date.parse(a.started) - Date.parse(b.started))
      .map((agent) => ({
        ...agent,
        steps: agent.steps.slice(-SHOWN),
        count: agent.steps.length,
        signal: signalOf(agent, now),
      }));
  } catch {
    return [];
  }
}
