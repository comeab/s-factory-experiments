// factory.config.mjs: everything the software factory knows about this repository. Copy this file to
// the repository's root as factory.config.mjs and change what differs; a field left out keeps the
// default of scripts/factory/config.mjs. BOOTSTRAP.md says how to find each answer in a repository.
//
// This example is a Node repository with an API and a web app in apps/, a Postgres the API's tests
// need, Vitest and Playwright, and a test environment the main branch deploys to.
import { container } from "./scripts/factory/services.mjs";

export default {
  // The dashboard's title.
  name: "Example factory",
  // How the dashboard looks until a developer chooses otherwise in its header: "classic",
  // "assembly-line", "silent-picture", "kitchen", "mission-control", "pit-lane", "arcade", "metro",
  // "post-office" or "guild", and whether each job's card shows the face of who has it.
  dashboard: { theme: "assembly-line", faces: true },

  // The GitHub labels the factory reads and writes. Create them in the repository first.
  labels: {
    factory: "factory", // the developer's go-ahead for the factory to take an issue
    ready: "ready-for-development", // planning's word that the issue can be built
    needsRefresh: "needs-refresh", // the issue may no longer say what is to be built
    bug: "bug", // a bug the test after a merge found, filed for the factory
    decision: "decision", // an issue that asks a person to decide, and records the answer
    design: "design-review", // the developer sees and approves the planned design before the build
  },
  // The risks at which the developer always approves the planned design before the build. Intake asks
  // for it besides, for a change it finds structural (a new module, a data model, a public API).
  design: { review: ["high"] },
  // Whether an issue needs labels.ready as well as labels.factory. Bugs the factory filed never do.
  requireReady: true,

  // The files every agent holds a change to, besides the nearest AGENTS.md to what it changes.
  rules: ["AGENTS.md", "CONTRIBUTING.md"],

  // What judges a branch or instructs the agents. A job that changes one is sent back.
  protected: [
    ".claude/",
    ".github/",
    ".husky/",
    "docs/factory/",
    "scripts/factory/",
    "factory.config.mjs",
  ],

  // The checks a branch needs, from the paths it changes, as [name, shell command]. They run one after
  // another, in a worktree of the branch, with CI=1: run what CI runs for the same paths.
  checks(paths) {
    const api = paths.some((path) => path.startsWith("apps/api/"));
    const web = paths.some((path) => /^(apps\/web|packages)\//.test(path));
    return [
      ["install", "npm ci"],
      ["lint", "npm run lint"],
      ["requirements", "node scripts/factory/check-specs.mjs && node scripts/factory/desired.mjs check"],
      ...(api ? [["api", "npm test --workspace apps/api"]] : []),
      ...(web ? [["web", "npm test --workspace apps/web"], ["e2e", "npx playwright test"]] : []),
    ];
  },

  // Ports the browser tests start their own servers on. The gate refuses to run while one answers,
  // since the tests would reach another checkout's server.
  ports: [5173, 4173],

  // A service the tests need. `needed` gets the changed paths and the test files the touched
  // requirements cite. `start` answers the environment the tests read the service from.
  services: {
    needed: (paths, testFiles) =>
      [...paths, ...testFiles].some((path) => path.startsWith("apps/api/")),
    start: () =>
      container({
        image: "postgres:17",
        port: 5432,
        env: { POSTGRES_PASSWORD: "factory" },
        ready: ["pg_isready", "-U", "postgres"],
        answer: (address) => ({
          DATABASE_URL: `postgres://postgres:factory@${address}/postgres`,
        }),
      }),
  },

  // How a fresh checkout gets its dependencies, before the proof of main runs its tests.
  install: "npm ci",

  // The project's own rules for a pull request's title and a branch's name, or null for Conventional
  // Commits and <type>/<issue>-<words>: { title(text), branch(name) }, each answering
  // { errors: [], warnings: [] }.
  conventions: null,

  // Paths whose change needs a reviewer of its own, whatever the plan said.
  surfaces: {
    interface: [/^apps\/web\/src\/.*\.(?:tsx|css)$/],
    security: [
      /^apps\/api\/src\/(?:auth|routes|middleware)\//,
      /(^|\/)(?:package\.json|package-lock\.json)$/,
    ],
  },

  // What a test file is, and what a change to the tests' own settings looks like.
  tests: {
    file: /(^|\/)tests?\/|\.(?:test|spec)\.[cm]?[jt]sx?$/,
    settings: /(^|\/)(?:vitest|playwright)[\w.-]*\.[cm]?[jt]s$/,
  },

  // Proving the specs: where each cited test lives, and how its run is made.
  proof: {
    // The folders `git ls-tree` reads tests from.
    roots: ["apps", "packages", "tests"],
    // From the deepest layer to the widest: [key, label, the paths of its tests].
    layers: [
      ["api", "API", /^apps\/api\//],
      ["web", "Web app", /^apps\/web\//],
      ["shared", "Shared", /^packages\//],
      ["e2e", "End to end", /^tests\/e2e\//],
    ],
    // A cited test file → its run. Files with the same key run together, in `where`, by the runner
    // `kind` names; `item` is what that runner is given.
    runOf(file) {
      if (file.startsWith("tests/e2e/")) return { key: "e2e", kind: "playwright", where: ".", item: file };
      const where = file.split("/").slice(0, 2).join("/");
      return { key: where, kind: "vitest", where, item: file.slice(where.length + 1) };
    },
    // Built in: vitest, jest, playwright, dotnet. A runner of your own is
    // { command(run, report) → [command, args, env], read(text) → [{ name, outcome }] }.
    runners: {},
  },

  // The environment that main deploys to, where the tester uses what was merged. `commit()` answers
  // the commit it runs once its deployment succeeded, or null while it does not. Leave it out and a
  // merge delivers the job, with no test after it.
  deployment: {
    url: "https://staging.example.com",
    notes: "Sign in with the test users of docs/testing.md. Never use the production address.",
    async commit() {
      const response = await fetch("https://staging.example.com/version.json");
      return response.ok ? (await response.json()).commit : null;
    },
    // Whether a merge changed anything the environment runs, from its changed paths. Unless said, a
    // merge of documents alone (docs/, *.md) is not tested.
    affects: (paths) => paths.some((path) => !/^docs\/|\.md$/.test(path)),
  },

  // The registry of what is to be built (its shape is in docs/factory/registry.md).
  registry: { path: "requirements/registry.yaml" },

  // The dashboard's map: stages are the order a user lives the product in, bands the work around it.
  groups: [
    ["stage", "Sign up", "Accounts and onboarding", ["accounts", "onboarding"]],
    ["stage", "Use", "The product's main work", ["projects", "tasks"]],
    ["band", "Platform", "What everything else stands on", ["notifications", "audit"]],
  ],

  // Documents of desires kept word for word and split by chapter (##) and section (###): a
  // requirements specification, a product brief. Cited as "<id>/<chapter> > <section> ¶n".
  documents: [{ id: "brief", path: "docs/brief.md" }],
  // Further batches of desires, one Markdown file each: requests, notes of meetings, answers.
  desires: "docs/desires",

  // A Markdown table of questions asked of the documents, with a State column (Open, Answered,
  // Partial, Interim) and the decision issues that answer each. Null when decisions live only in
  // issues.
  decisionLog: null,

  // What the project knows about itself, each a path from the root, or null when it keeps none. The
  // agents read them, and the gate holds a branch to the boundaries. BOOTSTRAP.md agrees them with the
  // developer, and creates the ones the project wants and does not have yet.
  knowledge: {
    // Architecture decision records, one Markdown file each with a Status line. Accepted ones hold
    // like the rules. A job adds one only through a design the developer approved.
    adrs: "docs/adr",
    // The product's terms: what each means, and what the code calls it.
    glossary: "docs/glossary.md",
    // Which files may not import which, as a table: | Files | May not import | Why |. The gate fails a
    // branch that adds an import breaking one. A job may not change it.
    boundaries: "docs/architecture/boundaries.md",
    // What the analyst learned from each job, and what the developer decided. A job may not change it.
    lessons: "docs/factory-lessons.md",
  },

  // The headings of the work issue form that the factory reads.
  // `item` names the registry item, `part` its part, `sources` the sections of the documents it builds.
  issueFields: { item: "Registry item", part: "Registry part", sources: "Source references" },
};
