// How a pull request's title and a branch's name must read. By default, Conventional Commits and
// <type>/<issue>-<words>; a project with rules of its own gives `conventions: { title, branch }` in
// factory.config.mjs, each answering { errors: [], warnings: [] }.
import { config } from "./config.mjs";

export const COMMIT_TYPES = [
  "feat",
  "fix",
  "docs",
  "chore",
  "refactor",
  "test",
  "build",
  "ci",
  "perf",
  "style",
  "revert",
];
export const BRANCH_TYPES = ["feature", "fix", "docs", "chore", "refactor", "test", "build", "ci", "perf"];
const SUBJECT = new RegExp(`^(${COMMIT_TYPES.join("|")})(\\([a-z0-9]+(-[a-z0-9]+)*\\))?!?: \\S`);
const MAX_SUBJECT = 100;
const MAX_BRANCH = 60;

/** A title, or a commit's subject, as Conventional Commits writes it. */
export function checkTitle(title) {
  const errors = [];
  if (!SUBJECT.test(title)) {
    errors.push(
      `Start it with '<type>(<scope>): ', the type one of ${COMMIT_TYPES.join(", ")} and the optional scope in lowercase kebab-case.`,
    );
  }
  if (title.length > MAX_SUBJECT) errors.push(`Keep it within ${MAX_SUBJECT} characters.`);
  if (title.endsWith(".")) errors.push("Do not end it with a period.");
  return { errors, warnings: [] };
}

/** A branch's name: <type>/<issue>-<at most five lowercase words>. */
export function checkBranch(name) {
  const errors = [];
  const [type, ...rest] = name.split("/");
  if (!BRANCH_TYPES.includes(type) || rest.length !== 1) {
    errors.push(`Use <type>/<issue>-<words>, the type one of ${BRANCH_TYPES.join(", ")}.`);
    return { errors, warnings: [] };
  }
  const match = /^(?:\d+-)?([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(rest[0]);
  if (!match) errors.push("The words must be lowercase ASCII, separated by single hyphens.");
  else if (match[1].split("-").length > 5) errors.push("Keep it to at most five words.");
  if (name.length > MAX_BRANCH) errors.push(`Keep the name within ${MAX_BRANCH} characters.`);
  return { errors, warnings: [] };
}

/** The project's rule for a title, or the default. */
export const titleProblems = (title) => (config().conventions?.title ?? checkTitle)(title);

/** The project's rule for a branch's name, or the default. */
export const branchProblems = (name) => (config().conventions?.branch ?? checkBranch)(name);
