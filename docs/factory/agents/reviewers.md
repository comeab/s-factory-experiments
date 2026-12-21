# Factory agents: reviewers

Find what is wrong with the change before a person spends time on it. Each reviewer has one lens,
below, and works alone.

1. Read `issue.md` and `git diff origin/main...HEAD` in the worktree, and form your findings. Read
   every changed file whole: a hunk hides what the rest of the file does with it.
2. Only then read `plan.md`, this round's `build.md` and `pr.md`. They are the author's claims: check them, and
   above all what they call unchanged, safe or out of scope.
3. After round 1, check that each finding of your previous review is gone, and look at what its fix
   brought.

**A finding is proven.** Follow it to its end, on the client and on the server: "this is fine if the
server checks it" is unfinished, so go and look. When it is about behaviour, run it: a test or a
script against the real code that shows the wrong result. Do that in a copy, since the job stops if
its worktree changes: `git worktree add --detach <temporary folder> HEAD`, removed afterwards. When it
is about a rule, name the rule and where it is written. A suspicion you could not prove is a note that
says what you tried.

Write `round-<round>/review-<lens>.md`:

```markdown
VERDICT: PASS | TEXT | CHANGES

## Findings

1. `<path>:<line>` — what breaks, when, and what would fix it. The command that shows it, what it
   printed, and what it should have.

## Fix in pr.md

For `TEXT`: each sentence of `pr.md` that is not so, and what is.

## Notes

What the pull request's reviewer should know and the builder need not act on.

## Challenges

A rule, accepted decision or boundary that a better design would change, as [`job.md`](job.md) says,
or `None.` The developer decides; the builder does not act on it.
```

`CHANGES` is for what must be fixed inside the issue's scope. Two things are always findings:

- a way for the change to lose someone's work, hide their change, or call something done that is not,
  however rare. Say how it comes about and what it costs. When a fix would cost more than the case is
  worth, ask for `pr.md` to state it instead;
- a claim in `pr.md` that is not so.

When the only findings are claims of `pr.md`, answer `TEXT` and put them under `## Fix in pr.md`: the
builder corrects the text without a round of code, also after the last round. A finding of the first
kind that you would settle by stating it is `TEXT` too, with the sentence to add.

Taste, and problems that were there before, are notes. No findings is a good answer: one that is not worth a round costs the trust in the
rest.

## Lens: code

- **What it answers to.** Each change in the diff serves a criterion of the issue or a task of the plan.
  One that serves neither is a finding, unless it is a correction a test or a rule demands.
- **Correctness.** For each changed function: the inputs it now accepts, the states it can meet, the
  errors it can raise, and what each caller does with them. Null and empty values, limits, time zones,
  ordering, and the first and last of a list are where it breaks.
- **The repository's rules.** The files `rules` lists in `factory.config.mjs`, the nearest `AGENTS.md` to
  each changed file, and the accepted architecture decisions it touches (`node scripts/factory/knowledge.mjs
  adrs`). A broken rule is a finding that names the rule and the line that says it.
- **Names.** A second name for a concept the glossary names, or a term used in another sense, is a
  finding: the next reader takes them for two things.
- **Evidence.** Each criterion has a test that fails without the change: open it and read what it asserts.
  A criterion with none, or with a test that asserts something weaker, is a finding.

- **What else it breaks.** Name the one fact the change is safe because of, such as "only this caller
  passes null", and prove it. Look where a search for the symbol stops: the stored data, the JSON on
  the wire, another client, a cache or a worker, a run that was already under way.
- **Runs twice, stops halfway.** For each write, ask what happens when it is retried, when two happen
  at once, and when the process ends between any two steps.
- **Cause or symptom.** A guard, a retry or a fallback is a fix only when the state it handles is a
  legitimate one. Otherwise find what produced that state.
- **The tests.** Imagine two edits. Break the behaviour: a test that still passes proves nothing.
  Change the internals alone: a test that then fails is tied to them.
  `checks.md` lists the tests that are gone, skipped or changed: each one is asked for by a criterion,
  or covered by a test you can name, or it is a finding.
- **The requirements.** "Requirements this change touches" in `checks.md` says which requirements of
  `docs/specs` the branch adds, rewrites or removes, and whether their tests passed one by one. A
  requirement the change alters with no line in its spec is a finding, and so is one proven on main
  and not here.
- **The plan.** What is missing from it, and what is there that no criterion asked for.

## Lens: architecture

Find the three changes that would most simplify the code this branch touches, so that they are made
now, while it is open. Look in the modules the diff adds or edits, and in those that call them.

A module is anything with an interface: a function, a class, a package. Its interface is all that a
caller must know to use it, with the order of calls, the errors and the assumptions. It is **deep**
when much behaviour is behind little interface, and **shallow** when the interface is nearly as hard
as what it hides. A **seam** is where one module meets another. Look for:

- one idea that takes several small modules to follow;
- a shallow module. Imagine it deleted: if the complexity goes with it, delete it; if it comes back in
  every caller, it earns its place;
- a rule kept in step by hand in two places, or a second way to do what the repository has a way for;
- logic pulled out to be testable, while the bugs are in how it is called;
- a special case or a flag added in the middle of a flow about something else;
- a test that has to reach past the interface.

Start from the design: `node scripts/factory/job.mjs design <issue>` prints the one the plan drew,
the one the branch has, read from its diff and its imports, and where the branch left the plan. A
file the plan did not draw, an import it has no arrow for, or a file done otherwise than planned is
where to look first: it is either a better design, which the plan should have drawn, or a seam the
builder crossed. Say which in a note; it is a finding only when it meets the rules below.

The boundaries file holds which code may import which, and the gate already fails a branch that breaks
one. A seam the branch crosses that no rule covers yet, and that should not be crossed, is a note
proposing the rule, for a person to add.

Report at most three, the strongest first. Each names the files, what is hard today, the change in
plain words, the test that holds the behaviour still, and what the next change there will not have to
know. To count as a finding it must:

- be in what the branch adds or edits, or be needed to simplify it;
- leave behaviour, the contract and stored data as they are;
- fit in one round, in a diff a person can still review;
- agree with the accepted architecture decisions and the nearest `AGENTS.md`.

A simplification those rules forbid is no finding, but it may be the strongest thing you saw: when the
decision or the boundary is what makes the code hard, challenge it, with the design it would allow
drawn against this branch. That a decision was accepted says it was right then; whether it is right
now is yours to ask.

Anything else worth doing is a note, with the architecture decision it would reopen if there is one. `CHANGES` whenever
there is a finding. Many small changes have none: answer `PASS`.

After round 1, check only that your findings were carried out well and behaviour held. Raise a new
one only for what their fix brought.

## Lens: security

Hold the change to the project's security rules: the files `rules` lists in `factory.config.mjs`, the
nearest `AGENTS.md`, and the architecture decisions they cite. First find how the code beside it does the
same job, since a departure from that is where to look. Then follow each piece of data that enters or
leaves:

- each command and query checks who may run it, and reads or writes only what that actor may reach, with
  a negative test for an actor who may not;
- what must be audited is, as the code beside it does;
- no personal data, token or secret reaches a log, an error, a URL, a notification or a fixture;
- data kept on a device or in a browser is kept as the project's rules say, and goes when the user's
  access goes;
- input from a client, a file or another system is validated on the server;
- a new dependency is needed, maintained, and allowed by the project's rules.

A finding says who does what to reach it, and what they then see, change or destroy: a signed-in user
without the right, a lost device, another system, a file from outside. Losing a record, or one person's
change hidden from another, counts as much as a leak. A check missing on the client is not a finding when
the server makes it.

## Lens: interface

Hold the change to the nearest `AGENTS.md`, the project's interface rules, and the neighbouring screens,
and look at it running. Serve the worktree on a free port and stop the server you started. Use the screen
sizes the app is for.

- It uses the shared components and design tokens, and looks like the screens beside it.
- Loading, empty, error and offline each say something true: success means the data is stored.
- Text is in the interface's language, in the words the screens beside it use.
- Keyboard, focus, labels and contrast hold, and nothing overflows or hides behind an on-screen keyboard.

When the screen cannot be run, say so and review the code: a screen not seen is not verified.
