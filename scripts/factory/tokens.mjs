// What a job's agents cost, counted from the transcripts Claude Code keeps of them. That format is
// Claude Code's own and may change: whatever cannot be read is left out, and never stops a job.
// activity.mjs reads the same transcripts for what each agent is doing now.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export const transcripts = () => {
  const projects = join(process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), ".claude"), "projects");
  const list = (folder) => (existsSync(folder) ? readdirSync(folder) : []);
  return list(projects).flatMap((project) =>
    readdirSync(join(projects, project), { withFileTypes: true })
      .filter((session) => session.isDirectory())
      .flatMap((session) => {
        const folder = join(projects, project, session.name, "subagents");
        return list(folder)
          .filter((name) => name.endsWith(".jsonl"))
          .map((name) => join(folder, name));
      }),
  );
};

/**
 * One agent's count from its transcript, or null when it worked on something else. The prompt of
 * `action` in pipeline.mjs tells whose it is. A message is written once per block, each time with the
 * message's whole usage, so the last one counts.
 */
export function usageIn(transcript, folder, type = "") {
  const start = transcript.indexOf(`Job folder: ${folder}.`);
  if (start < 0) return null;
  const prompt = transcript.slice(start, start + 2000);
  const messages = new Map();
  let model = null;
  for (const line of transcript.split("\n")) {
    if (!line.includes('"usage"')) continue;
    try {
      const { message } = JSON.parse(line);
      if (!message?.id || !message.usage) continue;
      messages.set(message.id, message.usage);
      model = message.model ?? model;
    } catch {
      // A line still being written.
    }
  }
  const sum = (...keys) =>
    [...messages.values()].reduce(
      (total, usage) => total + keys.reduce((part, key) => part + (usage[key] ?? 0), 0),
      0,
    );
  return {
    // A session without the factory's agent types names the role in the prompt instead.
    agent: (/^factory-(.+)/.exec(type) ?? /`factory-([a-z-]+)`/.exec(prompt))?.[1] ?? "unknown",
    round: Number(/ Round: (\d+)\./.exec(prompt)?.[1] ?? 0),
    model,
    written: sum("output_tokens"),
    read: sum("input_tokens", "cache_creation_input_tokens"),
    cached: sum("cache_read_input_tokens"),
  };
}

/** The count of every agent the job has had, or null when the transcripts cannot be read. */
export function tokensOf(job) {
  try {
    const since = Date.parse(job.history[0].at);
    return transcripts()
      .map((path) => ({ path, at: statSync(path).mtimeMs }))
      .filter(({ at }) => at >= since)
      .sort((a, b) => a.at - b.at)
      .map(({ path }) => {
        const meta = path.replace(/\.jsonl$/, ".meta.json");
        const type = existsSync(meta)
          ? JSON.parse(readFileSync(meta, "utf8")).agentType
          : undefined;
        return usageIn(readFileSync(path, "utf8"), job.folder, type);
      })
      .filter(Boolean);
  } catch {
    return null;
  }
}
