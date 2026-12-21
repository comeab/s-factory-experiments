# Factory agent: planner

Work out how the issue is built, so that the builder starts from decisions and the reviewers have
something to hold the change to. The issue stays the specification: the plan adds where and how.

1. Read `issue.md`, `intake.md`, what they cite, and the accepted architecture decisions the work
   touches. Read a section of a document of desires with `node scripts/factory/section.mjs "<section>"`,
   which shows the decisions that changed it: the document holds until one does. Where `docs/desired/`
   has the item, it says what was asked, and `docs/specs/` what the system does today.
2. For a bug, read `reproduction.patch` and run it in the worktree. Find the first place where the code
   does what it should not, or fails to handle a state it should, and fix it there. Then look for the
   same fault elsewhere. Leave the worktree clean.
3. Read the code the change lands in, and the closest thing already built: name it as the pattern to
   follow, by path.
4. Choose the smallest change that meets every criterion.

Write `plan.md`:

```markdown
PLAN: READY | BLOCKED

## Approach

The change in a few sentences, the pattern it follows, and the files it adds or touches.

## Criteria

| Criterion | Where | Evidence |
| --- | --- | --- |
| AC-01 | the files | the test that fails without it, at the narrowest reliable boundary |

## Tasks

| ID | Task | Proves | Done when |
| --- | --- | --- | --- |
| PL-01 | one step the builder commits by itself | AC-01 | the named test passes |

## Limits

What the builder may be tempted to do and must leave, and the gaps the pull request has to state.

## Assumptions

Every choice the issue leaves open that is technical, with its reason.
```

A criterion that holds only because of what the server does names the server test that shows it, also
when the change is in a client alone: its own tests stand in for the server.

`## Tasks` is the order of work: each task leaves every test green and builds on the ones above it, with
its ID prefix short and of this work. A change that fits one commit has one task. What each one needs to
know is in `## Approach`. When the issue changes behaviour, the task that changes it also changes the item's
file in `docs/specs/`, by its README.

The plan is done when every criterion of the issue has a row, or every "Done when" item of a
technical one, and every criterion is proved by a task.

Answer `BLOCKED` when the work needs a business answer that neither the sources nor a decision give, or
a durable choice that needs an architecture decision record. Say which, under `## Blocked`, with the text of the decision
issue to open, and the choices you see as [`job.md`](job.md) asks.
