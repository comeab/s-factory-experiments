#!/usr/bin/env node
// What a repository already has for the factory to stand on, read when the factory is adopted
// (BOOTSTRAP.md): where it keeps its decisions, terms and import rules, and which checks guard it:
// formatting, linting, types, tests, hooks before a commit and a push, commit messages, secrets,
// dependencies. For what it lacks, it proposes a path or a check that fits its stack, for the
// developer to accept or decline. It changes nothing.
//
//   node scripts/factory/survey.mjs <repository> [--json]
//
// Found means a file or a dependency says so; nothing is run. A suggestion is only a suggestion: the
// developer chooses, and what they choose goes in a pull request of its own.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";

// ---- Reading the repository ---------------------------------------------------------------------

const SKIP = new Set(["node_modules", ".git", ".factory", "dist", "build", "bin", "obj", "target", ".venv", "venv", "vendor"]);

/** Every file of the repository: Git's list when it is one, else a walk that skips what is built. */
export function filesIn(root) {
  try {
    const listed = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 64 * 1024 * 1024,
    });
    return listed.split("\n").filter(Boolean);
  } catch {
    const found = [];
    const walk = (folder, depth) => {
      if (depth > 6) return;
      for (const name of readdirSync(folder)) {
        if (SKIP.has(name)) continue;
        const path = join(folder, name);
        if (statSync(path).isDirectory()) walk(path, depth + 1);
        else found.push(relative(root, path).split("\\").join("/"));
      }
    };
    walk(root, 0);
    return found;
  }
}

// ---- What it keeps -----------------------------------------------------------------------------

const ADR_FOLDERS = [
  "docs/adr",
  "docs/adrs",
  "docs/decisions",
  "docs/architecture/decisions",
  "docs/architecture/adr",
  "doc/adr",
  "doc/architecture/decisions",
  "adr",
  "adrs",
  "architecture/decisions",
  "decisions",
];
const GLOSSARIES = /(?:^|\/)(?:glossary|ubiquitous[-_]language|domain[-_]language|terms|CONTEXT)\.md$/i;
const DEFAULT_PATHS = {
  adrs: "docs/adr",
  glossary: "docs/glossary.md",
  boundaries: "docs/architecture/boundaries.md",
  lessons: "docs/factory-lessons.md",
};

/** The project's knowledge: each found, or proposed, with what says so. */
export function knowledgeOf({ files, read }) {
  const has = new Set(files);
  const folderWith = (folder) => files.filter((path) => path.startsWith(`${folder}/`) && path.endsWith(".md"));
  // adr-tools keeps its folder's name in .adr-dir.
  const named = has.has(".adr-dir") ? read(".adr-dir")?.trim() : null;
  const adrFolder = [named, ...ADR_FOLDERS].find((folder) => folder && folderWith(folder).length > 0);
  const glossary = files.find((path) => GLOSSARIES.test(path) && !path.includes("node_modules/"));
  const tool = boundaryTool({ files, read });
  return {
    adrs: adrFolder
      ? { found: true, path: adrFolder, why: `${folderWith(adrFolder).length} record${folderWith(adrFolder).length === 1 ? "" : "s"} in ${adrFolder}/` }
      : { found: false, path: DEFAULT_PATHS.adrs, why: "no folder of decision records: start one, with 0001 recording the choice to keep them" },
    glossary: glossary
      ? { found: true, path: glossary, why: `the terms are in ${glossary}` }
      : { found: false, path: DEFAULT_PATHS.glossary, why: "no glossary: start one with the terms the issues and the code use most" },
    boundaries: tool
      ? { found: true, path: null, why: `${tool.name} already holds the imports (${tool.where}): keep it in the checks, and set no boundaries file` }
      : { found: false, path: DEFAULT_PATHS.boundaries, why: "nothing holds which code may import which: start with the rules the code already keeps" },
    lessons: { found: false, path: DEFAULT_PATHS.lessons, why: "the factory's own: the analyst's lessons, and your decisions on them" },
  };
}

/** A tool the repository already holds its imports to, or null. */
function boundaryTool({ files, read }) {
  const first = (pattern) => files.find((path) => pattern.test(path));
  const cruiser = first(/(?:^|\/)\.dependency-cruiser\.(?:c?js|json|mjs)$/);
  if (cruiser) return { name: "dependency-cruiser", where: cruiser };
  for (const path of files.filter((one) => /(?:^|\/)(?:\.?eslint[\w.-]*|eslint\.config\.[cm]?[jt]s)$/.test(one))) {
    const text = read(path) ?? "";
    if (/no-restricted-paths|boundaries\/|enforce-module-boundaries/.test(text)) return { name: "ESLint's import rules", where: path };
  }
  for (const path of ["pyproject.toml", "setup.cfg", ".importlinter"].filter((one) => files.includes(one))) {
    if (/importlinter/.test(read(path) ?? "") || path === ".importlinter") return { name: "import-linter", where: path };
  }
  const golangci = first(/(?:^|\/)\.golangci\.ya?ml$/);
  if (golangci && /depguard/.test(read(golangci) ?? "")) return { name: "golangci-lint's depguard", where: golangci };
  const arch = files.find((path) => /\.(?:csproj|cs|java|kt|gradle|xml)$/.test(path) && /NetArchTest|ArchUnit/.test(read(path) ?? ""));
  if (arch) return { name: /NetArchTest/.test(read(arch)) ? "NetArchTest" : "ArchUnit", where: arch };
  return null;
}

// ---- The stack, and its checks -----------------------------------------------------------------

/** The stacks the repository is written in, from their manifests. */
export function stacksOf(files) {
  const any = (pattern) => files.some((path) => pattern.test(path));
  const stacks = [];
  if (any(/(?:^|\/)package\.json$/)) stacks.push(any(/(?:^|\/)tsconfig[\w.-]*\.json$/) ? "typescript" : "javascript");
  if (any(/(?:^|\/)(?:pyproject\.toml|requirements[\w.-]*\.txt|setup\.py|Pipfile)$/)) stacks.push("python");
  if (any(/\.(?:csproj|fsproj|sln)$/)) stacks.push("dotnet");
  if (any(/(?:^|\/)go\.mod$/)) stacks.push("go");
  if (any(/(?:^|\/)Cargo\.toml$/)) stacks.push("rust");
  if (any(/(?:^|\/)(?:pom\.xml|build\.gradle(?:\.kts)?)$/)) stacks.push("jvm");
  if (any(/(?:^|\/)Gemfile$/)) stacks.push("ruby");
  return stacks;
}

/** The package manager of a JavaScript repository, from its lockfile. */
const managerOf = (files) =>
  files.includes("pnpm-lock.yaml") ? "pnpm" : files.includes("yarn.lock") ? "yarn" : files.includes("bun.lockb") || files.includes("bun.lock") ? "bun" : "npm";

/**
 * What guards a commit, before it is made and before it is pushed: the hook runner and the hooks it
 * has, by stage, with the commands they run as written.
 */
export function hooksOf({ files, read }) {
  const hooks = { runner: null, where: null, stages: {} };
  const add = (stage, text) => {
    hooks.stages[stage] = [...(hooks.stages[stage] ?? []), text.trim()].filter(Boolean);
  };
  const husky = files.filter((path) => /^\.husky\/(?!_\/)[\w-]+$/.test(path));
  if (husky.length) {
    Object.assign(hooks, { runner: "husky", where: ".husky/" });
    for (const path of husky) add(path.slice(7), (read(path) ?? "").split("\n").filter((line) => line.trim() && !line.startsWith("#") && !/husky\.sh/.test(line)).join("; "));
  }
  const lefthook = files.find((path) => /^\.?lefthook\.ya?ml$/.test(path));
  if (lefthook) {
    Object.assign(hooks, { runner: "lefthook", where: lefthook });
    for (const [, stage, body] of (read(lefthook) ?? "").matchAll(/^([\w-]+):\n((?:[ \t]+.*\n?)*)/gm)) {
      if (/^(?:pre-|commit-msg|post-)/.test(stage)) add(stage, [...body.matchAll(/run:\s*(.+)/g)].map(([, run]) => run).join("; "));
    }
  }
  if (files.includes(".pre-commit-config.yaml")) {
    const text = read(".pre-commit-config.yaml") ?? "";
    Object.assign(hooks, { runner: "pre-commit", where: ".pre-commit-config.yaml" });
    const ids = [...text.matchAll(/-\s+id:\s*([\w.-]+)/g)].map(([, id]) => id);
    add(/pre-push/.test(text) ? "pre-push" : "pre-commit", ids.join(", "));
  }
  const manifest = files.includes("package.json") ? JSON.parse(read("package.json") || "{}") : {};
  if (manifest["simple-git-hooks"]) {
    Object.assign(hooks, { runner: "simple-git-hooks", where: "package.json" });
    for (const [stage, run] of Object.entries(manifest["simple-git-hooks"])) add(stage, String(run));
  }
  if (!hooks.runner && files.some((path) => path.startsWith(".githooks/"))) {
    Object.assign(hooks, { runner: "a hooks folder", where: ".githooks/" });
    for (const path of files.filter((one) => one.startsWith(".githooks/"))) add(path.slice(11), "");
  }
  return hooks;
}

/** Every dependency a manifest names, and the scripts of package.json, as one text to search. */
function manifestText({ files, read }) {
  const manifests = files.filter((path) =>
    /(?:^|\/)(?:package\.json|pyproject\.toml|requirements[\w.-]*\.txt|setup\.cfg|Directory\.Build\.props|Directory\.Packages\.props|[\w.-]+\.csproj|go\.mod|Cargo\.toml|Gemfile|pom\.xml|build\.gradle(?:\.kts)?)$/.test(path) &&
    !path.includes("node_modules/"),
  );
  return manifests.map((path) => read(path) ?? "").join("\n");
}

/**
 * The checks a repository of these stacks wants, each with how to tell it is there. `found` names
 * what says so; `stage` is where it pays: before a commit (fast, the staged files), before a push
 * (slower, the whole change), or in CI and the factory's gate (everything).
 */
export function checksOf({ files, read }) {
  const has = (pattern) => files.some((path) => pattern.test(path));
  const text = manifestText({ files, read });
  const workflows = files
    .filter((path) => /^\.github\/workflows\/.+\.ya?ml$|^\.gitlab-ci\.yml$|^azure-pipelines\.yml$/.test(path))
    .map((path) => read(path) ?? "")
    .join("\n");
  const said = (pattern) => pattern.test(text) || pattern.test(workflows);
  const stacks = stacksOf(files);
  const hooks = hooksOf({ files, read });
  const manager = managerOf(files);
  const checks = [];
  const check = (stack, kind, name, found, { stage, catches, add }) => {
    if (stack === "any" || stacks.includes(stack) || (stack === "javascript" && stacks.includes("typescript"))) {
      checks.push({ stack, kind, name, found: found || null, stage, catches, add });
    }
  };
  const evidence = (pattern, label) => (has(pattern) ? label ?? files.find((path) => pattern.test(path)) : null);

  // JavaScript and TypeScript.
  const biome = evidence(/(?:^|\/)biome\.jsonc?$/);
  const eslint = evidence(/(?:^|\/)(?:\.eslintrc[\w.]*|eslint\.config\.[cm]?[jt]s)$/);
  const prettier = evidence(/(?:^|\/)(?:\.prettierrc[\w.]*|prettier\.config\.[cm]?[jt]s)$/);
  check("javascript", "format and lint", "Biome", biome ?? (eslint && prettier ? `${eslint} and ${prettier}` : null), {
    stage: "pre-commit, on the staged files",
    catches: "style drift and the common bugs a linter finds, in one fast tool",
    add: `${manager === "npm" ? "npm i -D" : `${manager} add -D`} @biomejs/biome && npx biome init; then "biome check --write" on the staged files`,
  });
  if (!biome && eslint && !prettier) {
    check("javascript", "format", "Prettier", null, {
      stage: "pre-commit, on the staged files",
      catches: "formatting the linter leaves alone",
      add: "or move lint and format to Biome, which does both",
    });
  }
  check("typescript", "types", "tsc --noEmit", said(/tsc\b[^\n]*--noEmit|"typecheck"|"type-check"|vue-tsc|tsc -b|tsc --build/) ? "a type check script or CI step" : null, {
    stage: "pre-push, and CI",
    catches: "type errors that the build of a single package or the editor did not show",
    add: `a "typecheck": "tsc --noEmit" script, run before a push and in CI`,
  });
  check("javascript", "dead code", "Knip", said(/\bknip\b/) ? "knip" : null, {
    stage: "CI",
    catches: "unused files, exports and dependencies, which agents leave behind easily",
    add: "npx knip --init, then npx knip in CI",
  });
  check("javascript", "dependencies", `${manager} audit`, said(/\b(?:npm|pnpm|yarn) audit\b|osv-scanner|snyk|socket/) ? "an audit step" : null, {
    stage: "CI",
    catches: "dependencies with known vulnerabilities",
    add: `${manager} audit --audit-level=high in CI, or osv-scanner`,
  });

  // Python.
  check("python", "format and lint", "Ruff", said(/\bruff\b/) ? "ruff" : said(/\bblack\b/) && said(/flake8|pylint/) ? "black and flake8 or pylint" : null, {
    stage: "pre-commit, on the staged files",
    catches: "style drift and common bugs; replaces black, isort and flake8 in one fast tool",
    add: "ruff in the dev dependencies, [tool.ruff] in pyproject.toml; ruff check --fix and ruff format",
  });
  check("python", "types", "mypy or Pyright", said(/\bmypy\b|\bpyright\b|basedpyright/) ? "mypy or pyright" : null, {
    stage: "pre-push, and CI",
    catches: "type errors, once the code has hints",
    add: "pyright or mypy --strict on the packages that have hints, in CI",
  });
  check("python", "dependencies", "pip-audit", said(/pip-audit|safety\b|osv-scanner/) ? "an audit step" : null, {
    stage: "CI",
    catches: "dependencies with known vulnerabilities",
    add: "pip-audit in CI",
  });

  // .NET.
  check("dotnet", "format", "dotnet format", said(/dotnet format|csharpier/) ? "dotnet format or CSharpier" : null, {
    stage: "pre-commit, and CI with --verify-no-changes",
    catches: "style drift against .editorconfig",
    add: "dotnet format --verify-no-changes in CI; dotnet format on the staged files before a commit",
  });
  check("dotnet", "analysers", "warnings as errors", said(/TreatWarningsAsErrors>true|Nullable>enable/) ? "TreatWarningsAsErrors or Nullable in the projects" : null, {
    stage: "the build, so CI and the gate",
    catches: "null dereferences and analyser warnings, which then cannot pile up",
    add: "<Nullable>enable</Nullable> and <TreatWarningsAsErrors>true</TreatWarningsAsErrors> in Directory.Build.props",
  });
  check("dotnet", "dependencies", "vulnerable packages", said(/list package --vulnerable|NuGetAudit/) ? "an audit" : null, {
    stage: "CI",
    catches: "packages with known vulnerabilities",
    add: "dotnet list package --vulnerable --include-transitive in CI, or <NuGetAuditMode>all</NuGetAuditMode>",
  });

  // Go.
  check("go", "lint", "golangci-lint", has(/(?:^|\/)\.golangci\.ya?ml$/) || said(/golangci-lint/) ? "golangci-lint" : null, {
    stage: "pre-push, and CI",
    catches: "go vet, staticcheck and many more in one run",
    add: "a .golangci.yml, and golangci-lint run in CI",
  });
  check("go", "dependencies", "govulncheck", said(/govulncheck/) ? "govulncheck" : null, {
    stage: "CI",
    catches: "vulnerable code paths the module actually calls",
    add: "govulncheck ./... in CI",
  });

  // Rust.
  check("rust", "lint", "Clippy", said(/clippy/) ? "clippy" : null, {
    stage: "pre-push, and CI with -D warnings",
    catches: "the common mistakes and non-idiomatic code",
    add: "cargo clippy --all-targets -- -D warnings in CI; cargo fmt --check too",
  });
  check("rust", "dependencies", "cargo-deny", said(/cargo-deny|cargo deny|cargo-audit|cargo audit/) ? "cargo-deny or cargo-audit" : null, {
    stage: "CI",
    catches: "vulnerable or wrongly licensed crates",
    add: "cargo deny check in CI",
  });

  // Every repository.
  check("any", "hooks", "a hook runner", hooks.runner ? `${hooks.runner} (${hooks.where})` : null, {
    stage: "on every developer's machine, and the factory's builder",
    catches: "what is cheap to catch before a commit or a push, so CI and the gate fail less",
    add: stacks.includes("python")
      ? "pre-commit, with .pre-commit-config.yaml"
      : stacks.some((one) => ["javascript", "typescript"].includes(one))
        ? "lefthook (one file, runs hooks in parallel) or husky with lint-staged"
        : stacks.includes("dotnet")
          ? "Husky.Net, or lefthook"
          : "lefthook, which needs no runtime of its own",
  });
  check("any", "hooks", "a pre-commit hook", hooks.stages["pre-commit"]?.join("; ") || null, {
    stage: "pre-commit",
    catches: "formatting and lint on the staged files, in seconds",
    add: "format and lint the staged files only; keep it under ten seconds, or people skip it",
  });
  check("any", "hooks", "a pre-push hook", hooks.stages["pre-push"]?.join("; ") || null, {
    stage: "pre-push",
    catches: "type errors and failing unit tests, before CI spends a run on them",
    add: "the type check and the unit tests of what changed",
  });
  check("any", "commit messages", "commitlint", hooks.stages["commit-msg"]?.join("; ") || (said(/commitlint|commitizen|conventional-pre-commit/) ? "commitlint" : null), {
    stage: "commit-msg",
    catches: "commit messages that break the project's convention, which the factory's titles follow",
    add: "commitlint with @commitlint/config-conventional, in a commit-msg hook",
  });
  check("any", "secrets", "gitleaks", said(/gitleaks|trufflehog|detect-secrets|ggshield/) || has(/(?:^|\/)\.gitleaks\.toml$/) ? "a secret scanner" : null, {
    stage: "pre-commit, and CI",
    catches: "keys and passwords committed by mistake, by a person or an agent",
    add: "gitleaks protect --staged before a commit, gitleaks detect in CI",
  });
  check("any", "workflows", "actionlint", has(/^\.github\/workflows\//) ? (said(/actionlint/) ? "actionlint" : null) : "no GitHub workflows", {
    stage: "CI",
    catches: "mistakes in the workflow files, which otherwise show only when they run",
    add: "actionlint in CI",
  });
  check("any", "dependencies", "Dependabot or Renovate", has(/^\.github\/dependabot\.ya?ml$|(?:^|\/)renovate\.json5?$|^\.github\/renovate\.json5?$/) ? "dependency updates" : null, {
    stage: "on GitHub",
    catches: "dependencies that fall behind, a few at a time",
    add: ".github/dependabot.yml, weekly, grouped by ecosystem",
  });
  check("any", "editors", "EditorConfig", has(/^\.editorconfig$/) ? ".editorconfig" : null, {
    stage: "in every editor",
    catches: "line endings, indentation and final newlines that differ by editor",
    add: "a .editorconfig at the root",
  });
  return { stacks, hooks, checks };
}

// ---- The report --------------------------------------------------------------------------------

export function survey({ files, read }) {
  return { knowledge: knowledgeOf({ files, read }), ...checksOf({ files, read }) };
}

/** The survey as Markdown, for the developer to decide on. */
export function report({ knowledge, stacks, hooks, checks }) {
  const row = (cells) => `| ${cells.join(" | ")} |`;
  const missing = checks.filter((one) => !one.found);
  return [
    "# What the repository has for the factory",
    `Written in: ${stacks.join(", ") || "nothing this survey knows"}. Hooks: ${hooks.runner ? `${hooks.runner}, ${Object.keys(hooks.stages).join(", ") || "none set"}` : "none"}.`,
    "## Knowledge: the paths for `knowledge` in factory.config.mjs",
    [
      row(["Field", "Path", "Found", "Why"]),
      row(["---", "---", "---", "---"]),
      ...Object.entries(knowledge).map(([field, { found, path, why }]) =>
        row([`\`${field}\``, path ? `\`${path}\`` : "null", found ? "yes" : "proposed", why]),
      ),
    ].join("\n"),
    "## Checks it has",
    checks.filter((one) => one.found).map((one) => `- **${one.kind}**: ${one.name}, from ${one.found}`).join("\n") || "None found.",
    "## Checks it could add",
    missing.length
      ? [
          row(["Check", "Catches", "Where it runs", "How"]),
          row(["---", "---", "---", "---"]),
          ...missing.map((one) => row([`**${one.kind}**: ${one.name}`, one.catches, one.stage, one.add])),
        ].join("\n")
      : "Nothing: it has a check of every kind this survey knows.",
  ].join("\n\n");
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const [root, flag] = process.argv.slice(2);
  if (!root || !existsSync(root)) {
    console.error("use: survey.mjs <repository> [--json]");
    process.exit(2);
  }
  const files = filesIn(root);
  const read = (path) => {
    try {
      return readFileSync(join(root, path), "utf8");
    } catch {
      return null;
    }
  };
  const found = survey({ files, read });
  console.log(flag === "--json" ? JSON.stringify(found, null, 2) : report(found));
}
