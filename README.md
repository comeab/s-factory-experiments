# Software factory for Claude Code and GitHub Copilot

An agent pipeline that takes the GitHub issues a developer hands it to pull requests a person reviews and
merges, then tests what was merged on a test environment and sends the bugs back through the same line.
Scripts decide what follows each stage, so the line is the same every time; agents do the work a stage
needs a judgement for. It never chooses work, decides behaviour or merges.

It was extracted from a production project, where it ran on real issues, and made project-neutral: every
fact about a repository lives in one `factory.config.mjs`.

![The dashboard as an assembly line: a crate per job moves along a conveyor past a station for each stage, with the crew's faces; two jobs that need the developer wait on red pallets below the line.](docs/factory/images/hero.webp)

## The line

```text
issue labelled `factory`, assigned to the developer
  intake ──── is the text still true and ready? questions go on the issue; a bug gets a failing test
  plan ────── each acceptance criterion → where it goes and the test that proves it; the design as a diagram
  design ──── for a structural change: the developer approves the planned design, or sends it back
  build ◀─────────┐  commits on its own branch, in its own worktree
  gate (script) ──┤  the repository's own checks for the changed paths, its import rules, then the proof of its requirements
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
moving across a themed floor (an **assembly line**, flat or **isometric**, a **silent picture**, a **restaurant kitchen**, **mission
control**, a **pit lane**, a **retro arcade**, a **metro map**, a **post office** or a **medieval guild**),
with or without the faces of the crew. It shows what each running agent is doing and warns when one looks stuck, notifies the developer when a job needs them, offers an agent's
questions as choices, draws the planned design and the built one with where they part, takes the analyst's lessons
for the developer to accept or reject,
opens each pull request on a review brief, pauses, resumes, reruns and drops jobs,
and charts the time and tokens of the line week by week. `FACTORY_DEMO=1 node scripts/factory/dashboard.mjs`
shows them with made-up jobs.

The same jobs in every look, as the demo shows them:

<table>
<tr>
<td><img src="docs/factory/images/classic.webp" alt="The classic board: a column per stage, a card per job" width="300"><br>Classic board</td>
<td><img src="docs/factory/images/silent-picture.webp" alt="The silent picture look: giant gears in black and white, told in intertitles" width="300"><br>Silent picture</td>
<td><img src="docs/factory/images/kitchen.webp" alt="The restaurant kitchen look: order tickets move from the printer to the stove and the pass" width="300"><br>Restaurant kitchen</td>
</tr>
<tr>
<td><img src="docs/factory/images/mission-control.webp" alt="The mission control look: rockets from the proposal to liftoff and orbit" width="300"><br>Mission control</td>
<td><img src="docs/factory/images/pit-lane.webp" alt="The pit lane look: race cars through scrutineering and the pit stop" width="300"><br>Pit lane</td>
<td><img src="docs/factory/images/arcade.webp" alt="The retro arcade look: pixel levels with a boss per reviewer" width="300"><br>Retro arcade</td>
</tr>
<tr>
<td><img src="docs/factory/images/metro.webp" alt="The metro map look: a train per job on a transit line" width="300"><br>Metro map</td>
<td><img src="docs/factory/images/post-office.webp" alt="The post office look: parcels sorted, franked and sent out in the van" width="300"><br>Post office</td>
<td><img src="docs/factory/images/guild.webp" alt="The medieval guild look: scrolls drafted, forged and sealed in wax" width="300"><br>Medieval guild</td>
</tr>
<tr>
<td colspan="3"><img src="docs/factory/images/isometric.webp" alt="The assembly line in isometric: machines along the back wall with their crew, crates of different sizes on the belt, a rework belt behind it, and the jobs that need the developer on red pallets at the front" width="912"><br>Assembly line, isometric</td>
</tr>
</table>

Inside a job: an agent's question answered with a click, what each agent is doing (one of them flagged as
looking stuck), and the numbers of the line.

<table>
<tr>
<td><img src="docs/factory/images/answer.webp" alt="A stopped job's page: the verifier's question with three suggested answers, the recommended one chosen and written into the answer" width="300"></td>
<td><img src="docs/factory/images/live.webp" alt="A job in review: one reviewer finished, one working, and the security reviewer flagged for running the same failing test again and again" width="300"></td>
<td><img src="docs/factory/images/numbers.webp" alt="The numbers page: pull requests and tokens by week, tokens and time by stage, and how often each review sent work back" width="300"></td>
</tr>
</table>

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
[`factory.config.example.mjs`](factory.config.example.mjs), and open one pull request. On the way,
`scripts/factory/survey.mjs` finds where the target keeps its architecture decisions, its glossary and
the rules of which code may import which, and which checks guard it: formatter, linter, type check,
hooks before a commit and a push, commit messages, secrets, dependencies. The developer agrees the paths,
which the agents then read and the gate holds a branch to, and picks the missing checks the survey
proposes for the target's stack, added in a pull request of their own. Then a developer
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
