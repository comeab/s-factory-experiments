// What bootstrap reads of a repository: where it keeps its knowledge, and which checks guard it.
import assert from "node:assert/strict";
import { test } from "node:test";
import { checksOf, hooksOf, knowledgeOf, report, stacksOf, survey } from "./survey.mjs";

const repo = (contents) => ({ files: Object.keys(contents), read: (path) => contents[path] ?? null });
const missing = (found) => found.checks.filter((one) => !one.found).map((one) => one.name);
const present = (found) => found.checks.filter((one) => one.found).map((one) => `${one.name}: ${one.found}`);

test("a TypeScript repository with its decisions, terms, import rules and hooks has what it needs", () => {
  const found = survey(
    repo({
      "package.json": JSON.stringify({ scripts: { typecheck: "tsc --noEmit", lint: "eslint ." }, devDependencies: { knip: "5" } }),
      "pnpm-lock.yaml": "",
      "tsconfig.json": "{}",
      ".eslintrc.json": "{}",
      ".prettierrc": "{}",
      ".dependency-cruiser.cjs": "module.exports = {}",
      "docs/decisions/0001-use-postgres.md": "# 1. Use Postgres\n\nStatus: Accepted\n",
      "CONTEXT.md": "# Terms\n",
      ".husky/pre-commit": "#!/bin/sh\n. \"$(dirname \"$0\")/_/husky.sh\"\nnpx lint-staged\n",
      ".husky/pre-push": "pnpm typecheck && pnpm test\n",
      ".husky/commit-msg": "npx --no -- commitlint --edit $1\n",
      ".husky/_/husky.sh": "",
      ".github/workflows/ci.yml": "steps:\n  - run: pnpm audit --prod\n  - run: gitleaks detect\n  - uses: rhysd/actionlint@v1\n",
      ".github/dependabot.yml": "",
      ".editorconfig": "",
    }),
  );
  assert.deepEqual(found.stacks, ["typescript"]);
  assert.deepEqual(found.knowledge.adrs, { found: true, path: "docs/decisions", why: "1 record in docs/decisions/" });
  assert.equal(found.knowledge.glossary.path, "CONTEXT.md");
  assert.deepEqual(
    [found.knowledge.boundaries.found, found.knowledge.boundaries.path],
    [true, null],
    "a tool that holds the imports already needs no boundaries file",
  );
  assert.deepEqual(found.hooks.stages, {
    "commit-msg": ["npx --no -- commitlint --edit $1"],
    "pre-commit": ["npx lint-staged"],
    "pre-push": ["pnpm typecheck && pnpm test"],
  });
  assert.deepEqual(missing(found), []);
  assert.ok(present(found).includes("Biome: .eslintrc.json and .prettierrc"));
  assert.match(report(found), /## Checks it could add\n\nNothing: it has a check of every kind this survey knows\./);
});

test("a bare repository gets the checks of its stack proposed, and paths for what it keeps", () => {
  const python = survey(repo({ "pyproject.toml": "[project]\nname = 'x'\n", ".github/workflows/ci.yml": "run: pytest\n" }));
  assert.deepEqual(python.stacks, ["python"]);
  assert.deepEqual(missing(python), [
    "Ruff",
    "mypy or Pyright",
    "pip-audit",
    "a hook runner",
    "a pre-commit hook",
    "a pre-push hook",
    "commitlint",
    "gitleaks",
    "actionlint",
    "Dependabot or Renovate",
    "EditorConfig",
  ]);
  assert.match(python.checks.find((one) => one.name === "a hook runner").add, /^pre-commit/);
  assert.deepEqual(
    Object.values(python.knowledge).map(({ found, path }) => [found, path]),
    [
      [false, "docs/adr"],
      [false, "docs/glossary.md"],
      [false, "docs/architecture/boundaries.md"],
      [false, "docs/factory-lessons.md"],
    ],
  );
  const table = report(python);
  assert.match(table, /\| `adrs` \| `docs\/adr` \| proposed \|/);
  assert.match(table, /\| \*\*format and lint\*\*: Ruff \| .* \| pre-commit, on the staged files \|/);

  const dotnet = checksOf(repo({ "src/App/App.csproj": "<Project><PropertyGroup><Nullable>enable</Nullable></PropertyGroup></Project>" }));
  assert.deepEqual(dotnet.stacks, ["dotnet"]);
  assert.ok(missing(dotnet).includes("dotnet format"));
  assert.ok(!missing(dotnet).includes("warnings as errors"), "Nullable says the analysers are on");
  assert.ok(!missing(dotnet).includes("actionlint"), "no workflows, nothing to lint");
});

test("hooks are read from each runner, and import rules from the tools that keep them", () => {
  assert.deepEqual(
    hooksOf(repo({ "lefthook.yml": "pre-commit:\n  commands:\n    lint:\n      run: npx biome check --write {staged_files}\npre-push:\n  commands:\n    test:\n      run: npm test\n" })).stages,
    { "pre-commit": ["npx biome check --write {staged_files}"], "pre-push": ["npm test"] },
  );
  assert.deepEqual(
    hooksOf(repo({ ".pre-commit-config.yaml": "repos:\n  - repo: x\n    hooks:\n      - id: ruff\n      - id: ruff-format\n" })).stages,
    { "pre-commit": ["ruff, ruff-format"] },
  );
  assert.deepEqual(hooksOf(repo({ "package.json": JSON.stringify({ "simple-git-hooks": { "pre-commit": "npx lint-staged" } }) })).stages, {
    "pre-commit": ["npx lint-staged"],
  });
  const linter = knowledgeOf(repo({ "pyproject.toml": "[tool.importlinter]\nroot_package = 'shop'\n" }));
  assert.match(linter.boundaries.why, /^import-linter already holds the imports \(pyproject\.toml\)/);
  const eslint = knowledgeOf(repo({ "eslint.config.js": "rules: { 'import/no-restricted-paths': ['error'] }" }));
  assert.match(eslint.boundaries.why, /^ESLint's import rules/);
  assert.equal(knowledgeOf(repo({ ".adr-dir": "doc/arch\n", "doc/arch/0001-x.md": "# 1. X" })).adrs.path, "doc/arch");
  assert.deepEqual(stacksOf(["go.mod", "web/package.json", "Cargo.toml"]), ["javascript", "go", "rust"]);
});
