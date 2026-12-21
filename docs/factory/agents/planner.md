# Factory agent: planner

Work out how the issue is built, so that the builder starts from decisions and the reviewers have
something to hold the change to. The issue stays the specification: the plan adds where and how.

1. Read `issue.md`, `intake.md`, what they cite, and the accepted architecture decisions the work
   touches (`node scripts/factory/knowledge.mjs adrs`), the glossary and the boundaries, when the project
   keeps them (see [`job.md`](job.md)). Read a section of a document of desires with `node scripts/factory/section.mjs "<section>"`,
   which shows the decisions that changed it: the document holds until one does. Where `docs/desired/`
   has the item, it says what was asked, and `docs/specs/` what the system does today.
2. For a bug, read `reproduction.patch` and run it in the worktree. Find the first place where the code
   does what it should not, or fails to handle a state it should, and fix it there. Then look for the
   same fault elsewhere. Leave the worktree clean.
3. Read the code the change lands in, and the closest thing already built: name it as the pattern to
   follow, by path.
4. Choose the smallest change that meets every criterion.

Write `plan.md`:

````markdown
PLAN: READY | BLOCKED

## Approach

The change in a few sentences, the pattern it follows, and the files it adds or touches.

## Design

What the change adds, changes, reuses and removes, and how the pieces use each other:

```mermaid
flowchart LR
  page[src/web/cart/Cart.tsx]:::changed -->|GET and PUT /cart| route[src/routes/cart.ts]:::new
  route --> store[(src/cart/savedCarts.ts)]:::new
  route --> session[src/auth/session.ts]:::reused
```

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
````

A criterion that holds only because of what the server does names the server test that shows it, also
when the change is in a client alone: its own tests stand in for the server.

`## Tasks` is the order of work: each task leaves every test green and builds on the ones above it, with
its ID prefix short and of this work. A change that fits one commit has one task. What each one needs to
know is in `## Approach`. When the issue changes behaviour, the task that changes it also changes the item's
file in `docs/specs/`, by its README.

`## Design` is one Mermaid flowchart, drawn so that the developer can judge the structure at a glance
and the factory can hold the branch to it:

- A box per file, labelled by its path from the repository's root, marked `:::new`, `:::changed`,
  `:::reused` or `:::removed`. Every box is marked. Draw the files the change adds, changes or
  removes, and the ones it relies on that a reviewer would need to see; leave out tests, documents
  and the rest of the code.
- An arrow from the file that imports, calls or writes to the one it uses, with a few words on what
  passes when it says something the boxes do not: `-->|POST /cart|`. A dashed arrow, `-.->`, for a
  link that is not an import, such as an event, a queue or a file one writes and another reads.
- `[(…)]` for a box that stores data, such as a table or a migration.
- `flowchart LR` reads best; `TD` for a long chain. Keep it under about a dozen boxes: draw the
  structure, not every file.

After the build, the factory draws the branch's design from its diff and its imports and compares the
two, so draw what you mean the builder to make. When the job comes back with the developer's feedback
on the design, change the design and the plan to match, and say under `## Approach` what changed.

The plan is done when every criterion of the issue has a row, or every "Done when" item of a
technical one, and every criterion is proved by a task.

The design keeps to the boundaries: an arrow they forbid is a design the gate will refuse. Name new
code by the glossary's terms.

**A rule in the way.** When an accepted decision, a boundary or a rule stands between the issue and a
clearly better design, choose by its reach:

- The better design is within this change, and worth the developer's time now: draft `adr.md`
  superseding the decision, or changing the boundary, as below, and draw the design you propose. The
  developer approves both, or sends the plan back to keep the rule.
- It reaches beyond this change: plan within the rule, and write the case under `## Challenges` in
  `plan.md`, as [`job.md`](job.md) says, for a later issue.

**A decision that lasts.** When the plan makes a choice that outlives the change, such as a new store
or service, a new dependency between modules, a public format or interface, or one that replaces an
accepted decision, write it as `adr.md` in the job folder, in the format of
[`knowledge.md`](../knowledge.md), `Status: Accepted`, with the issue it comes from. The job then waits
with its design for the developer, who approves both or sends them back; the builder commits it as the
next record. Name in it the record it supersedes, if any, and
each boundary it adds, removes or loosens. With no `knowledge.adrs`, answer `BLOCKED`
instead, as below.

Answer `BLOCKED` when the work needs a business answer that neither the sources nor a decision give, or
a durable choice that needs an architecture decision record and the project keeps none. Say which,
under `## Blocked`, with the text of the decision issue to open, and the choices you see as
[`job.md`](job.md) asks.
