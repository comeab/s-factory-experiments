// What the factory knows about the repository it works in. Every project-specific fact lives in
// factory.config.mjs at the repository's root; this file reads it and fills in the defaults. Nothing
// else in scripts/factory names a language, a framework, a folder of the project or a server.
//
// It is read once, when this module loads: from FACTORY_CONFIG when set, else from the nearest
// factory.config.mjs above the working directory. The factory's own tests call configure() instead.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";

/**
 * The defaults: a repository with Conventional Commits, `npm test`, Vitest and Playwright, no services
 * and no deployment. Each field is described in factory.config.example.mjs.
 */
export const DEFAULTS = {
  name: "Software factory",
  // How the dashboard looks until a developer chooses otherwise in its header: a theme of
  // dashboard/themes.js, and whether the crew's faces show.
  dashboard: { theme: "classic", faces: false },
  labels: {
    factory: "factory",
    ready: "ready-for-development",
    needsRefresh: "needs-refresh",
    bug: "bug",
    decision: "decision",
    // An issue whose planned design the developer sees, and approves, before it is built.
    design: "design-review",
  },
  // The risks at which the developer always sees the planned design before the build, such as
  // ["high"]. Intake asks for it besides, for a change it finds structural, and so does labels.design.
  design: { review: [] },
  // A job runs only when the issue has labels.ready too; null lets labels.factory alone start it.
  requireReady: true,
  // The files the agents hold every change to, besides the nearest AGENTS.md.
  rules: ["AGENTS.md"],
  // What judges a branch, and what instructs the agents: a job may not change it.
  protected: [".claude/", ".github/", "docs/factory/", "scripts/factory/", "factory.config.mjs"],
  // The checks a branch's changed paths need, as [name, shell command], run one after another.
  checks: (_paths) => [["test", "npm test"]],
  // Ports the browser tests start their own servers on: the gate waits while one is taken.
  ports: [],
  // A service the tests need, such as a database in a container. `needed(paths, testFiles)` says
  // when; `start()` starts it, removes it when the process exits, and answers the environment the
  // tests read it from. See container() in services.mjs.
  services: null,
  // Installs the dependencies in a fresh checkout, before the proof of main runs its tests.
  install: null,
  // Conventional Commits and <type>/<issue>-<words> branches, unless the project has its own rules.
  conventions: null,
  // What a diff touches that needs its reviewer, as path patterns. Tests are never counted.
  surfaces: { interface: [], security: [] },
  // What a test file is, and what a change to the tests' own settings looks like.
  tests: {
    file: /(^|\/)tests?\/|\.(?:test|spec)\.[cm]?[jt]sx?$/,
    settings: /(^|\/)(?:vitest|playwright|jest)[\w.-]*\.[cm]?[jt]s$/,
  },
  // Where the specs' tests live, from the deepest layer to the widest, and how each is run.
  proof: {
    roots: ["."],
    layers: [["unit", "Unit", /\.(?:test|spec)\.[cm]?[jt]sx?$/]],
    // A cited test file → the run it belongs to: { key, kind, where, item }. `kind` names a runner.
    runOf: (file) => ({ key: "vitest", kind: "vitest", where: ".", item: file }),
    runners: {},
  },
  // The commit a test environment runs, once its deployment succeeded: { commit(), url, notes,
  // affects(paths) }. commit() may be async. With none, a merge delivers the job and nothing is tested
  // after it.
  deployment: null,
  // The registry of what is to be built: one item per area, each with parts in a state of readiness.
  registry: { path: "requirements/registry.yaml" },
  // The dashboard's map: the registry's items, in groups. Items in none show as "Not placed yet".
  groups: [],
  // Documents of desires that are split per chapter (## ) and section (### ), kept word for word.
  documents: [],
  // Further batches of desires, one file each, numbered through.
  desires: "docs/desires",
  // A table of questions asked of the documents and their answers, or null.
  decisionLog: null,
  // What the project knows about itself, which the agents read and the gate holds a branch to: each a
  // path from the repository's root, agreed with the developer when the factory is adopted, or null
  // when it keeps none. See knowledge.mjs.
  knowledge: { adrs: null, glossary: null, boundaries: null, lessons: null },
  // The headings of the work issue form that the factory reads.
  issueFields: { item: "Registry item", part: "Registry part", sources: "Source references" },
};

let current = null;

/** The config, with every default filled in. Only tests call it with an object. */
export function configure(own = {}) {
  current = {
    ...DEFAULTS,
    ...own,
    labels: { ...DEFAULTS.labels, ...own.labels },
    dashboard: { ...DEFAULTS.dashboard, ...own.dashboard },
    tests: { ...DEFAULTS.tests, ...own.tests },
    proof: { ...DEFAULTS.proof, ...own.proof },
    surfaces: { ...DEFAULTS.surfaces, ...own.surfaces },
    design: { ...DEFAULTS.design, ...own.design },
    knowledge: { ...DEFAULTS.knowledge, ...own.knowledge },
    registry: { ...DEFAULTS.registry, ...own.registry },
    issueFields: { ...DEFAULTS.issueFields, ...own.issueFields },
  };
  return current;
}

/** The nearest factory.config.mjs at or above `from`, or null. */
function nearest(from) {
  for (let folder = from; ; folder = dirname(folder)) {
    if (existsSync(join(folder, "factory.config.mjs"))) return join(folder, "factory.config.mjs");
    if (dirname(folder) === folder) return null;
  }
}

const path = process.env.FACTORY_CONFIG || nearest(process.cwd());
configure(path ? (await import(pathToFileURL(path).href)).default : {});

export const config = () => current;
