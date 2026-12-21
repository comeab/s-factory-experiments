// What the dashboard's Requirements page shows: the registry's items in the groups of config().groups,
// each with its parts and the requirements its spec states, and whether the last proof found them
// true. It reads one commit, the one proof.mjs last proved, or origin/main before any proof.
import { execFileSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { config } from "./config.mjs";
import { allSources, desiredRequirements, ledgerOf } from "./desired.mjs";
import { LAYERS, lastProof, PROOF, requirementsOf, snapshot } from "./proof.mjs";
import { registryOf } from "./sources.mjs";
import { REPO } from "./state.mjs";

/**
 * The groups of config().groups, stages in the order a user lives the product and bands of the work
 * around it, with every item of the registry in one: an item placed nowhere shows under "Not placed
 * yet".
 */
export function groupsOf(ids, groups = config().groups) {
  const placed = new Set(groups.flatMap(([, , , members]) => members));
  const rest = ids.filter((id) => !placed.has(id));
  return [
    ...groups.map(([kind, name, about, members]) => ({
      kind,
      name,
      about,
      items: members.filter((id) => ids.includes(id)),
    })),
    ...(rest.length > 0
      ? [{ kind: "band", name: "Not placed yet", about: "New in the registry", items: rest }]
      : []),
  ];
}

/** The page's data, from a commit's files and the proof of that commit. */
export function mapOf({ commit, read, ...files }, proof) {
  const registry = registryOf(read);
  const proven = new Map(
    proof?.commit === commit ? proof.requirements.map((one) => [one.key, one]) : [],
  );
  const requirements = requirementsOf({ read, ...files });
  const items = registry.map(
    ({ id, title, module, scope, checkpoint, issue, sources, parts }) => ({
      id,
      title,
      module,
      scope,
      checkpoint: checkpoint ?? null,
      issue: issue ? Number(issue) : null,
      sources,
      parts: parts.map(({ name, state, decisions }) => ({ name, state, decisions })),
      requirements: requirements
        .filter((one) => one.item === id)
        .map(({ key, name, line, sources, instead, scenarios, proofs }) => {
          const found = proven.get(key);
          return {
            name,
            line,
            sources,
            instead,
            scenarios,
            status: found?.status ?? null,
            proofs: proofs.map(({ proof, layer }) => ({
              proof,
              layer,
              result: found?.proofs.find((one) => one.proof === proof)?.result ?? null,
            })),
          };
        }),
    }),
  );
  const { byItem, sources } = askedOf({ read, ...files }, items);
  return {
    commit,
    proof: proven.size > 0 ? { at: proof.at, services: proof.services ?? false } : null,
    layers: LAYERS().map(([key, label]) => [key, label]),
    documents: config().documents.map(({ id, path }) => {
      const text = read(path);
      return {
        id,
        chapters: text.match(/^## /gm)?.length ?? 0,
        sections: text.match(/^### /gm)?.length ?? 0,
      };
    }),
    groups: groupsOf(items.map((item) => item.id)),
    items: items.map((item) => ({ ...item, desired: byItem[item.id] })),
    sources,
  };
}

/**
 * What each item was asked for, beside what its spec says is built: a desired requirement is built
 * when a requirement of the spec cites it, and proven when that one is. Then every source, and whether
 * it was converted.
 */
export function askedOf({ read, desired = [], ledgers = [], desires = [] }, items) {
  const asked = desiredRequirements(read, desired);
  const byItem = Object.fromEntries(
    items.map((item) => [
      item.id,
      asked
        .filter((one) => one.item === item.id)
        .map(({ id, name, amended, withdrawn }) => ({
          id,
          name,
          amended: amended.length,
          withdrawn: withdrawn.length > 0,
          built: item.requirements
            .filter((one) => one.sources.includes(id))
            .map((one) => ({ name: one.name, status: one.status })),
        })),
    ]),
  );
  const converted = new Set(ledgers);
  const sources = allSources(read, desires).map((source) => ({
    id: source.id,
    name: source.name,
    paragraphs: source.sections.reduce((sum, one) => sum + one.units.length, 0),
    converted: converted.has(ledgerOf(source.id)),
  }));
  return { byItem, sources };
}

let kept = { key: null, value: null };

/** The page's data, worked out again only when the commit or the proof changes. */
export function requirementsMap() {
  const proof = lastProof();
  // Before any proof: main as last fetched, or the checkout itself in a repository with no remote yet.
  const resolve = (ref) => {
    try {
      return execFileSync("git", ["rev-parse", "--short", ref], {
        cwd: REPO,
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
      }).trim();
    } catch {
      return null;
    }
  };
  const commit = resolve(proof?.commit ?? "origin/main") ?? resolve("HEAD");
  const stamp = existsSync(PROOF) ? statSync(PROOF).mtimeMs : 0;
  const key = `${commit}:${stamp}`;
  if (kept.key !== key) kept = { key, value: mapOf(snapshot(REPO, commit), proof) };
  return kept.value;
}
