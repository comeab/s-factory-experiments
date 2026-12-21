# Adopting the factory

The procedure an agent follows to bring this factory into a repository, the **target**. You copy its
files, write the target's `factory.config.mjs`, point the agents' procedures at the target's own rules,
and open one pull request a person reviews. The factory's code stays as it is: everything specific to the
target goes in the config and in the few places step 6 names.

Work on a branch of the target, `chore/<issue>-software-factory` or the target's own branch rule. Push
nothing and open nothing before step 9.

## 1. Read the target

Read, and note what you find, for the config:

- **CI**: the workflow files under `.github/workflows/`. For each job: the paths that trigger it, the
  install command, and the commands it runs. These become `checks`.
- **Test runners** and where their tests live: Vitest, Jest, Playwright, `dotnet test`, pytest, Go…, and
  any test that needs a database or another service, with how CI provides it (a `services:` block, a
  compose file).
- **Package manager** and its install command for a fresh checkout.
- **Rules**: `AGENTS.md` (and nested ones), `CLAUDE.md`, `CONTRIBUTING.md`, commit and branch
  conventions, commit hooks, the pull request template, review checklists, security and interface rules.
- **Issues**: the issue forms under `.github/ISSUE_TEMPLATE/`, the labels in use (`gh label list`), and how
  a decision is asked for and recorded.
- **Deployment**: what `main` deploys to, how to tell which commit a test environment runs, and how a
  synthetic user signs in there.
- **Desires**: requirement documents, product briefs, the registry of what is to be built if there is
  one, and any table of questions and answers about them.
- **What it knows and what guards it**: `node scripts/factory/survey.mjs <target>`, from this
  repository, lists where the target keeps architecture decisions, its terms and the rules of what may
  import what, and the checks it has: formatter, linter, type check, hooks before a commit and a push,
  commit messages, secrets, dependencies. For what it lacks, it proposes a path or a check that fits its
  stack. It changes nothing; step 4 takes it to the developer.

Done when you can answer every field of `factory.config.example.mjs` from what you read, or know that
the target has nothing for it.

## 2. Copy the factory

From this repository into the target, at the same paths:

| Path | What it is |
| --- | --- |
| `scripts/factory/` | every script, the dashboard, and the factory's own tests |
| `docs/factory/` | how the factory works, the registry's shape, the issue's fields, the agents' procedures |
| `docs/specs/README.md`, `docs/desired/README.md`, `docs/desires/README.md` | the formats of what is built, what was asked, and the batches of desires |
| `.claude/agents/factory-*.md` | the agents, each pointing at its procedure |
| `.claude/skills/factory/SKILL.md` | the `/factory` command |
| `.github/agents/factory-*.agent.md`, `.github/skills/factory/SKILL.md` | the same agents and command, for GitHub Copilot |
| `.github/workflows/issue-freshness.yml` | the daily mark of issues something moved under |

Leave out `README.md`, `BOOTSTRAP.md`, `factory.config.example.mjs` and `package.json`: they are this
repository's, not the target's. Add `.factory/` to the target's `.gitignore`: jobs, worktrees and proofs
live there.

The factory's packages, the `dependencies` of this repository's `package.json`, go into the target's own
`package.json`, as `devDependencies` when the target ships its dependencies, with the target's package
manager. A target with no `package.json` at its root, such as a .NET or Python project, gets a private one
that holds only these. Without them the dashboard still runs, on the classic board alone.

Done when every path of the table is in the target, the packages are installed, and `git status` shows
nothing else added besides the package manifest and its lockfile.

## 3. Write `factory.config.mjs`

Copy `factory.config.example.mjs` to the target's root as `factory.config.mjs`, and replace each field
with the target's answer from step 1. A field the target has nothing for takes the default of
`scripts/factory/config.mjs`, so delete it rather than leave the example's value.

- **`checks(paths)`**: run what CI runs for the same paths, as `[name, command]`, install first. Prefer
  the target's own scripts (`npm run lint`) to copies of their commands, so the two never drift.
- **`services`**: only when a test needs one. `container()` from `scripts/factory/services.mjs` runs an
  image on a free port; `answer` gives the environment the tests read it from, under the same names CI
  uses.
- **`proof`**: `layers` from the target's test folders, `runOf` from how its runners are invoked. A runner
  other than vitest, jest, playwright or dotnet needs a `runners` entry: its command, and how to read its
  report into `{ name, outcome }`.
- **`deployment`**: leave it out when nothing deploys on merge. Otherwise `commit()` answers the commit
  the test environment runs only once its whole deployment succeeded, and `notes` tells the tester how to
  sign in as a synthetic user and what it must not touch.
- **`protected`**: the target's CI, hooks, check scripts and agent instructions, besides the factory's
  own paths.
- **`surfaces`**: the paths whose change needs a security or interface review in the target: its
  authentication, access rules, dependency manifests and settings; its screens and styles.
- **`registry`, `groups`, `documents`, `desires`, `decisionLog`, `issueFields`**: see step 7.
- **`knowledge`**: see step 4.

Done when `node -e 'import("./scripts/factory/config.mjs").then(m => console.log(Object.keys(m.config())))'`
prints the fields without an error, and every value in the file came from the target.

## 4. Agree what the project keeps, and what guards it

Take the survey of step 1 to the developer, and let them decide. Ask once, with every proposal
listed, the survey's table as it printed it: what they decline stays out.

**Knowledge.** [`docs/factory/knowledge.md`](docs/factory/knowledge.md) says what each file is for and
who reads it. For each of `adrs`, `glossary`, `boundaries` and `lessons`, the developer accepts the
path found, the one proposed, another of theirs, or none:

- A path the target has: set it in `knowledge`, and read the file to check that the factory reads it as
  the target meant: `node scripts/factory/knowledge.mjs` says what it found.
- A path proposed and accepted: set it, and write the starting file `knowledge.md` gives for it, in
  this pull request. For `boundaries`, write only rules that `main` keeps today, and check each with a
  search: the gate reads new imports alone, and an old one would fall on the first branch that edits
  its file.
- A tool of the target's that already holds its imports: leave `boundaries` out, and keep the tool in
  `checks`.
- Declined: leave the field out.

**Checks.** For each check the survey found missing, the developer says whether the target takes it.
What they choose changes the target's own tooling, so it goes in a pull request of its own, before
this one or beside it, by the target's rules:

- Add each one to CI first, and to a hook only if it is fast: the formatter, the linter and a secret
  scan on the staged files before a commit, in seconds; the type check and the unit tests of what changed
  before a push; everything else in CI.
- A check must pass on `main` the day it is added. Format the whole code in a commit of its own; start
  a linter from its recommended rules, and turn off, in its config, each rule `main` breaks, listed in
  the pull request as debt to pay. A rule switched on later fixes what it finds in the same change.
- Pin each tool's version in the target's manifest or config, so a hook and CI run the same one.
- The factory's builder commits in worktrees, so the hooks run for it too: it installs the dependencies
  first (`install`), and a hook that needs more than those, such as a binary on the developer's
  machine, says how to get it in the target's contributing guide.

Then, in this pull request, `checks` runs what CI runs now, the new checks included once their pull
request merged, and `protected` lists the files that hold them: the hooks (`.husky/`, `lefthook.yml`,
`.pre-commit-config.yaml`), the linter's and the formatter's configs, `boundaries` and `lessons`.

Done when every field of `knowledge` is set or left out by the developer's choice, each file it names
exists, `node scripts/factory/knowledge.mjs` reads them, and the checks they chose have a pull request
of their own.

## 5. Check the conventions

`scripts/factory/conventions.mjs` holds Conventional Commits and `<type>/<issue>-<words>` branches. When
the target's rules differ, set `conventions: { title(text), branch(name) }` in the config, each answering
`{ errors, warnings }`, rather than editing the script.

Done when a branch name and a pull request title written by the target's rules pass the config's
conventions.

## 6. Point the agents at the target's rules

The procedures in `docs/factory/agents/` hold no project's rules: they read `rules`, `deployment` and the
rest of the config. Change them only where the target needs more than the config gives, and keep each
change to one line where you can:

- `rules` lists the files every agent holds a change to: the target's `CONTRIBUTING.md`, review
  checklist, security and interface guides.
- The tester's sign-in and limits come from `deployment.notes`: write them there, not in `tester.md`.
- A bug form of the target's own: its headings in the bug template of `tester.md`.
- A pull request template: the builder fills the target's, so nothing to change.

Done when no procedure names a path, command or rule the target does not have
(`grep -rn "docs/\|scripts/\|\.md" docs/factory/agents` and check each hit exists).

## 7. Requirements: start where the target is

The pipeline from issue to pull request needs none of this. The requirement side (specs, desires, proof,
the dashboard's map) needs a registry:

- **The target has a registry**: set `registry.path`, and convert it to [the shape](docs/factory/registry.md)
  if it differs, in this same pull request.
- **It has none**: write `requirements/registry.yaml` with an item per area of the product and a part per
  piece of work already planned, each part `ready` or `provisional`. Keep it short: planning grows it.
- **Documents of desires** (a requirements specification, a brief): list each in `documents` with an `id`;
  their `##` headings become chapters, and `###` sections. Leave the text as it is.
- **No document**: leave `documents` empty. The first batch of `docs/desires/` is the brief the project
  was given, and later requests follow as their own batches.
- **A table of answered questions** about the documents: `decisionLog`, when it has a State column
  (Open, Answered, Partial, Interim) and cites the decision issues.
- **`groups`**: the dashboard's map, items in the order a user lives the product, and bands for the work
  around it.
- **`issueFields`**: the headings of the target's work issue form for the sources, the registry item and
  the registry part. [`issue-form.md`](docs/factory/issue-form.md) has a form to start from when it has
  none.

Write no spec and convert no source in this pull request: `docs/specs/` and `docs/desired/` start with
their READMEs, and fill in as work merges and `/factory formalize` runs.

Done when `node scripts/factory/check-specs.mjs` and `node scripts/factory/desired.mjs check` exit 0, and
`node scripts/factory/desired.mjs sources` lists every source you expected.

## 8. Prove it runs

In the target:

1. `node --test scripts/factory/*.test.mjs`: the factory's own tests, with their own config.
2. `node scripts/factory/job.mjs queue`: reads GitHub, lists what it would start, changes nothing.
3. `node scripts/factory/dashboard.mjs`, then open <http://127.0.0.1:4700>: the board, and the
   Requirements page with the registry's items in their groups. Choose each theme in the header: none
   says it did not load. Stop the server you started.
4. When `services` is set: `node scripts/factory/services.mjs <one test command that needs it>`.
5. When `knowledge` is set: `node scripts/factory/knowledge.mjs`, which reads each file it names.
6. `node scripts/factory/proof.mjs`, once a spec exists: every cited test runs, and `.factory/proof.json`
   is written.

Create the labels `labels` names, when the target lacks them:
`gh label create <name> --description "<what it means>"`, for `factory`, `ready-for-development`,
`needs-refresh`, `bug` and `decision` as the config calls them. Ask the developer before creating them:
labels are visible to the whole team.

Done when every command above exits 0 (or the developer chose to skip one, and the pull request says so).

## 9. Open the pull request

One pull request, by the target's rules, saying:

- what the factory does and does not do: it takes only issues a developer labelled, never merges, and
  never changes what judges it;
- every config value, and where in the target it came from;
- what was not set up, and why: no deployment, no services, no registry yet;
- the knowledge paths the developer agreed, those declined, and the checks they chose, with the pull
  request that adds them;
- the commands of step 8 and what they printed.

Done when the pull request is open and a person is asked to review it. The factory does not run on any
issue before it merges.

## Updating a target later

The target's copy is the target's: it may hold local changes. To bring in a newer factory:

1. Compare `scripts/factory/`, `docs/factory/`, the `.claude` files and the factory's `.github` files of this repository with the target's
   (`diff -r`), from the commit the target last took, which its pull request names.
2. Take each change whose reason applies to the target; keep the target's own changes, and add new config
   fields with the target's values, and new packages of `package.json`.
3. Run step 8 again, and open a pull request that names this repository's commit.
