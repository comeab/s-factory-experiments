// What GitHub says of a job's pull request while a person has it: whether it was merged or closed, whether
// it still merges, and what the team wrote on it.
import { ANSWER } from "./state.mjs";

const QUERY = `query($url: URI!) { resource(url: $url) { ... on PullRequest {
  state mergedAt mergeable mergeCommit { oid }
  comments(last: 50) { nodes { ...said } }
  reviews(last: 50) { nodes { ...said } }
  reviewThreads(last: 100) { nodes { isResolved path line comments(last: 20) { nodes { ...said } } } }
} } }
fragment said on Comment { body createdAt authorAssociation author { login }
  ... on IssueComment { url } ... on PullRequestReview { url } ... on PullRequestReviewComment { url } }`;

/** The team, by GitHub's word for an author. What anyone else writes never reaches an agent. */
export const TEAM = new Set(["OWNER", "MEMBER", "COLLABORATOR"]);

/** The arguments with which `gh` asks about the pull request at this address. */
export const question = (url) => ["api", "graphql", "-f", `query=${QUERY}`, "-f", `url=${url}`];

/**
 * GitHub's answer as { state, mergedAt, merge, conflicts, comments }. `conflicts` is true only when
 * GitHub is sure: it works it out anew after each push to main, and says neither until then.
 */
export function pullIn(answer) {
  const pull = answer.data.resource;
  const threads = pull.reviewThreads.nodes.flatMap(({ isResolved, path, line, comments }) =>
    comments.nodes.map((one) => ({
      ...one,
      resolved: isResolved,
      place: line ? `${path}:${line}` : path,
    })),
  );
  const comments = [...pull.reviews.nodes, ...pull.comments.nodes, ...threads]
    .filter((one) => one.body.trim() && TEAM.has(one.authorAssociation))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(({ url, body, author, place = null, resolved = false }) => ({
      ...{ url, place, resolved, body: body.trim(), author: author?.login ?? "ghost" },
    }));
  return {
    state: pull.state,
    mergedAt: pull.mergedAt,
    merge: pull.mergeCommit?.oid ?? null,
    conflicts: pull.state === "OPEN" && pull.mergeable === "CONFLICTING",
    comments,
  };
}

/**
 * The comments the developer has not sent to the factory yet: those whose address is in none of their
 * words so far. A resolved thread needs nothing more.
 */
export function unsent(job, read, comments) {
  const words = [read(ANSWER)];
  for (let n = 1; n <= job.feedback; n += 1) words.push(read(`feedback-${n}.md`));
  const sent = words.join("\n");
  // An address is followed by a bracket, so one that begins another is not taken for it.
  return comments.filter((one) => !one.resolved && !sent.includes(`${one.url})`));
}

/** The open pull request that already does an issue's work, by its closing line or its branch. */
export const pullFor = (issue, pulls) =>
  pulls.find(
    ({ body, headRefName }) =>
      new RegExp(`\\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?):? +#${issue}\\b`, "i").test(body) ||
      new RegExp(`^[a-z]+/${issue}-`).test(headRefName),
  );

/** Every comment as Markdown, for the analyst. */
export const commentsFile = (comments) =>
  `# Comments on the pull request\n\n${
    comments
      .map(
        ({ author, place, url, body }) =>
          `@${author}${place ? ` on ${place}` : ""} (${url}):\n\n${body.replace(/^/gm, "> ")}`,
      )
      .join("\n\n") || "None."
  }\n`;
