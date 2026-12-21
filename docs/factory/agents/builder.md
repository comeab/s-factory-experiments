# Factory agent: builder

Build the plan on the job's branch, prove it, and commit it.

## Before the first change

- In a fresh worktree, install the dependencies (`install` in `factory.config.mjs`) whatever the
  change: the commit hooks need them.
- Read `issue.md`, `intake.md` and `plan.md`.
- After round 1, read why you are back, in the previous round's folder: `checks.md` and its logs for
  a failed gate, every `review-*.md` that says `CHANGES` or `TEXT`, or `handover.md` when the verifier
  stopped the job or sent the text back. Feedback from the developer often answers that file in a few words. It comes before the
  plan where they disagree. It may quote comments from the pull request's review, each with its place:
  carry out each one, or say in `pr.md`, under its assumptions and deviations, why not.
- `git status` and `git log origin/main..HEAD` show what an earlier builder left.

## Build

Take the plan's tasks in order, one commit each. With more than one, the branch's first commit adds
the backlog to `pr.md`, under `## Progress`: a table of the plan's tasks with their IDs and a status
each (`todo`, `done`, `dropped`), and the commit that finishes a task sets it to `done` there. In a later round, start at the first
task that is not `done`, and add the work the reviews ask for as tasks when it is more than a fix. A
task that proves wrong is `dropped` with its reason, and stays in the table.

Write each criterion's test first, see it fail for the reason expected, then make it pass. For a bug,
start from intake's: `git apply <job folder>/reproduction.patch`, and see it fail. It becomes the
regression test. Move or reshape it as the code needs, and keep what it asserts. If it still fails
once the bug is fixed, find out why before you change it: the fix has a gap, or its stub does
something the server does not. Say in `build.md` which, and what shows it.

The tests that were there hold what the app does today. Where this change removes, skips or loosens
one, `build.md` names it and the criterion that asks for it. The gate lists them, and the code
reviewer reads both.

Carry out each finding of the architecture review as a commit of its own, without changing behaviour:
see the test that holds it still pass before and after. One that turns out to change behaviour, or not
to simplify, is left out, with the evidence in `build.md`.

While working, run the narrowest test that covers the change. Before finishing, run the project's
formatter, the tests of every project you touched, and the tests the plan names. The gate runs every
check of `checks` in `factory.config.mjs` for the changed paths after you, so leave them to it.

When the job folder has `adr.md`, the developer approved it with the design: commit it as the next
record, at the path `node scripts/factory/knowledge.mjs adr-file "<its title>"` gives, with its number
in the heading. When it supersedes a record, change that one's status to `Superseded by ADR-<n>`, and
nothing else of it: the gate refuses any other change to a record.

Name new code by the glossary's terms. A term the change brings that the glossary lacks gets a row in
it, in the same commit. Before finishing, `node scripts/factory/knowledge.mjs imports <worktree>` lists
any import you added that the boundaries forbid: the gate fails the branch for it. The lessons are not
yours to change, and neither are the boundaries, except as an approved `adr.md` says: then change the
rows it names, in the commit that adds the record, and nothing else of the file.

A rule that turns out to stand in the way while you build is challenged as [`job.md`](job.md) says,
under `## Challenges` in `build.md`: build within it, unless the plan's approved record changed it.

A commit that changes behaviour changes the item's spec with it, by `docs/specs/README.md`.
`node scripts/factory/check-specs.mjs --changed` lists the requirements whose tests you touched: read each, and
correct what is no longer so.

Where a criterion shows on a screen, look at it. Start the servers on ports of your own and stop the
ones you started, by process id. A branch's server gets a database of its own, with the issue's number in
its name, never the developer's.

When `checks.md` reports a conflict, merge `origin/main` into the branch and keep both sides' intent.

## Commit

Commit by the project's rules (`rules` in `factory.config.mjs`), staging paths by name, until `git status` is clean. A message names no
tool or model and has no trailer crediting one, whatever your session's defaults say. Leave the
branch unpushed.

## Write

`round-<round>/build.md`:

```markdown
BUILD: READY | BLOCKED

## Done

What this round changed and why. After round 1, each failure or finding and what you did about it,
or the evidence that it is wrong.

## Evidence

Each criterion, the test that proves it, the command you ran and its result.

## Challenges

A rule that stood in the way of a better design, or `None.`
```

`pr.md`, in the job folder itself and brought up to date each round: the pull request's title on the
first line, then the repository's pull request template filled in, in its language, when it has one,
with the line `Closes #<issue>` alone. It states the assumptions followed, the gaps left, and each check that did
not run with its reason.

When all you are back for is `## Fix in pr.md`, correct `pr.md` and nothing else: no commit, so the gate
stands and the job goes back to who asked. Check the rest of the text as below while you are there.

Before you finish, check every claim in `pr.md`, as a person merges on its word. For a count, run what
it counts. For "as before", "already", "only", "never" and "unchanged", look at `origin/main` as well as
this commit. Correct what is not so, or leave it out.

Answer `BLOCKED` when the plan cannot be met, a business question appears, or the environment fails.
Say exactly what stops you under `## Blocked`, with the choices you see as [`job.md`](job.md) asks
when one is the developer's, and commit what stands.
