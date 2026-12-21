// The texts of the work issues that something moved under: what an agent found of each, and what became
// of it. Nothing here reaches GitHub: sync.mjs does. Each is a folder of .factory/texts/.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { header, Refused, section } from "./pipeline.mjs";
import { FACTORY, readerOf, writeWhole } from "./state.mjs";

const TEXTS = join(FACTORY, "texts");
export const VERDICT = "verdict.md";
export const NEW_TEXT = "issue-new.md";
/** What an agent may find of a text. The first two are written to the issue; the rest ask for a person. */
const VERDICTS = ["OUTDATED", "HOLDS", "BUILT", "UNWANTED", "UNDECIDED"];
export const WRITTEN = new Set(["OUTDATED", "HOLDS"]);

export const hash = (...parts) =>
  createHash("sha256").update(JSON.stringify(parts)).digest("hex").slice(0, 16);

export const folderOfText = (issue) => join(TEXTS, String(issue));

export function loadText(issue) {
  const file = join(folderOfText(issue), "text.json");
  if (!existsSync(file)) throw new Refused(`the text of #${issue} is not being checked`);
  return JSON.parse(readFileSync(file, "utf8"));
}

export function allTexts() {
  if (!existsSync(TEXTS)) return [];
  return readdirSync(TEXTS)
    .filter((name) => existsSync(join(TEXTS, name, "text.json")))
    .map(loadText)
    .sort((a, b) => a.issue - b.issue);
}

/**
 * Saves a text: `drafting` until an agent's answer is carried out, then `done`, `asks` when only a
 * person can go on, or `failed` when no usable answer came.
 */
export function saveText(text) {
  mkdirSync(text.folder, { recursive: true });
  const last = text.history.at(-1);
  if (last?.stage !== text.state)
    text.history.push({ stage: text.state, at: new Date().toISOString() });
  writeWhole(join(text.folder, "text.json"), `${JSON.stringify(text, null, 2)}\n`);
}

const headingsIn = (body) => body.match(/^#{1,6} .+$/gm)?.map((line) => line.trim()) ?? [];

/**
 * What the agent found of a text, or a refusal of what it wrote. Nobody reads a new text before it is
 * written, so one that lost a field of the issue is refused here.
 */
export function findingOf(text, read = readerOf(text)) {
  const refuse = (why) => {
    throw new Refused(`#${text.issue}: ${why}`);
  };
  const written = read(VERDICT);
  if (written === null) refuse(`${VERDICT} does not exist`);
  const verdict = header(written).TEXT;
  if (!VERDICTS.includes(verdict)) refuse(`${VERDICT} needs "TEXT: ${VERDICTS.join(" | ")}"`);
  const why = section(written, "Why");
  if (!why) refuse(`${VERDICT} needs "## Why"`);
  const question = section(written, "Question");
  if (verdict === "UNDECIDED" && !question) refuse(`${VERDICT} needs "## Question"`);
  if (verdict !== "OUTDATED") return { verdict, why, question, body: null };
  if (question) refuse(`an open question belongs in ${NEW_TEXT}, under "### To confirm"`);
  const body = read(NEW_TEXT)?.trim();
  if (!body) refuse(`${NEW_TEXT} does not exist`);
  if (body === text.body.trim()) refuse(`${NEW_TEXT} says what the issue says already`);
  const kept = headingsIn(body);
  const lost = headingsIn(text.body).filter((heading) => !kept.includes(heading));
  if (lost.length > 0) refuse(`${NEW_TEXT} lost ${lost.map((one) => `"${one}"`).join(", ")}`);
  return { verdict, why, question, body };
}

/** A text as the dashboard shows it. */
export function textSummary(text) {
  const { issue, title, url, ready, state, trouble, outcome } = text;
  const shown = { issue, title, url, ready, state, trouble, outcome, at: text.history.at(-1).at };
  if (state !== "done" && state !== "asks") return shown;
  try {
    return { ...shown, old: text.body, ...findingOf(text) };
  } catch (error) {
    if (!(error instanceof Refused)) throw error;
    return { ...shown, state: "failed", trouble: error.message };
  }
}
