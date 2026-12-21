# Software factory for Claude Code and GitHub Copilot

An agent pipeline that takes the GitHub issues a developer hands it to pull requests a person reviews and
merges, then tests what was merged on a test environment and sends the bugs back through the same line.
Scripts decide what follows each stage, so the line is the same every time; agents do the work a stage
needs a judgement for. It never chooses work, decides behaviour or merges.

It was extracted from a production project, where it ran on real issues, and made project-neutral: every
fact about a repository lives in one `factory.config.mjs`.

## The line

```text
issue labelled `factory`, assigned to the developer
  intake ──── is the text still true and ready? questions go on the issue; a bug gets a failing test
  plan ────── each acceptance criterion → where it goes and the test that proves it
  build ◀─────────┐  commits on its own branch, in its own worktree
  gate (script) ──┤  the repository's own checks for the changed paths, then the proof of its requirements
  review ─────────┘  code, architecture; security and interface when the change touches them
  verify            every criterion against its evidence
  hand-over         pushes the branch and opens the pull request
merged             by a person
  test              once the test environment runs the merge: uses it as its user would; files the bugs
  analysis          what each stage caught, missed and cost, and the lessons for the factory
```

A round is one pass of build, gate and review; after three the job goes to the developer. A live dashboard
on <http://127.0.0.1:4700> shows every job as a card on a board, takes the developer's answers, and maps
the product's requirements. Each developer picks its look in the header: the classic board, or the same jobs
moving across a themed floor (an **assembly line**, a **silent picture**, a **restaurant kitchen**, **mission
control**, a **pit lane**, a **retro arcade**, a **metro map**, a **post office** or a **medieval guild**),
with or without the faces of the crew. It shows what each running agent is doing and warns when one looks stuck, notifies the developer when a job needs them, offers an agent's
questions as choices, opens each pull request on a review brief, pauses, resumes, reruns and drops jobs,
and charts the time and tokens of the line week by week. `FACTORY_DEMO=1 node scripts/factory/dashboard.mjs`
shows them with made-up jobs.

Beside the line:

- **Living specs** (`docs/specs/`): what the system does today, requirement by requirement, each with its
  source and the tests that prove it. A pull request that changes behaviour changes its spec.
- **Proof**: a requirement is proven when every test it cites ran and passed, read test by test from the
  runners' reports, so a skipped test shows.
- **Desires → requirements** (`docs/desired/`): free-text desires, as documents and later batches, become
  numbered requirements filed per item of the registry. A script checks that every paragraph is cited or
  set aside; a second agent checks the words against the source. On `main` they change only by a later
  source or a closed decision.
- **Issues kept true**: a sync corrects the descriptions of open issues that decisions, the registry or
  the specs moved under, and a daily workflow marks those to read again.

## What a project needs

- A GitHub repository, and the `gh` CLI signed in.
- Node 22 or later, and `npm install` for the packages in `package.json`. Use a package wherever it
  makes the work simpler; the dashboard's themes draw with `lit-html` and take their type from
  Fontsource.
- Claude Code or GitHub Copilot: the pipeline's agents are its subagents, and `/factory` is its skill.
  Both point at the same procedures in `docs/factory/agents/`; only Claude Code's tokens are counted.
- Docker, only when tests need a service such as a database.

## Adopting it

Tell your agent, in the target repository:

> Adopt the software factory from https://github.com/comeab/s-factory-experiments, following its
> BOOTSTRAP.md.

[`BOOTSTRAP.md`](BOOTSTRAP.md) has it read the target's CI, test runners, rules, issue forms and
deployment, copy the factory's files, write `factory.config.mjs` from
[`factory.config.example.mjs`](factory.config.example.mjs), and open one pull request. Then a developer
labels an issue and runs `/factory run`.

## Layout

| Path | What it is |
| --- | --- |
| `factory.config.example.mjs` | every project-specific field, with an example; becomes the target's `factory.config.mjs` |
| `scripts/factory/` | the pipeline, the gate, the proof, the sync, the formalizer and the dashboard; `config.mjs` reads the config |
| `scripts/factory/dashboard/` | the dashboard's page; `themes.js` lists its themes, `scenes/` draws the themed floors, `faces.js` the crew |
| `docs/factory/README.md` | how the factory works, for the orchestrating session and for people |
| `docs/factory/agents/` | each agent's procedure |
| `docs/factory/registry.md`, `docs/factory/issue-form.md` | the registry's shape, and the work issue's fields |
| `docs/specs/`, `docs/desired/`, `docs/desires/` | the formats of what is built, what was asked, and the batches of desires |
| `.claude/agents/`, `.claude/skills/factory/` | the agents and the `/factory` command, for Claude Code |
| `.github/agents/`, `.github/skills/factory/` | the same agents and command, for GitHub Copilot |
| `.github/workflows/issue-freshness.yml` | the daily mark of issues something moved under |

The factory's own tests: `node --test scripts/factory/*.test.mjs`.

## Credits

The idea of a factory line of Claude Code agents comes from zazencodes'
[software-factory-claude-code-v2](https://github.com/zazencodes/zazencodes-season-3/tree/main/src/software-factory-claude-code-v2),
which is GPLv3. No code or text was copied from it: this is an original implementation.

The reviews borrow ideas, in their own words, from three MIT-licensed sets: Matt Pocock's
`improve-codebase-architecture` and `diagnosing-bugs` (architecture, reproduction), Lauren Tan's pstack
(proof by a run, blast radius, retries, judging a test by two edits), and Cursor's `thermos` (following a
finding to its end). The limits on what the factory starts by itself answer the questions of Matt Pocock's
`software-factory`.

No license is chosen yet.
