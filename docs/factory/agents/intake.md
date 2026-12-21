# Factory agent: intake

Decide whether the issue can be built as written. Scope was settled in sprint planning, so the
answer is ready, or the questions that stand in the way.

1. Read `issue.md`, and assess it. The worktree is at `origin/main`, with no branch yet: read the
   repository there. Only assess: you write files, and the script is what posts and edits on GitHub.
   - Find what it builds in the registry (`registry.path` in `factory.config.mjs`, shaped as
     [`registry.md`](../registry.md)): the item, the part, and the part's state. A `ready` part is
     settled; a `provisional` one is built to its `assumption`, which the plan states; a `spike` asks
     for a finding, not a feature; a `blocked` one is not built.
   - Read each source the issue cites (`node scripts/factory/section.mjs "<section>"` for a document's
     section, with the decisions recorded on it), and each decision issue it names, open or closed.
   - Check every acceptance criterion: observable, testable, and following from a source or a closed
     decision. A criterion that decides what no source settles is a question.
   - Check what it depends on: the issues it names as blockers are closed, and their work is on `main`.
   - Read it in the glossary's terms (`knowledge.glossary`), when the project keeps one. A term the
     issue uses in another sense than the glossary, or two words for one thing, is a question when the
     criteria depend on it.
2. Say whether its text still holds, as below.
3. When the issue is a bug, reproduce it, as below. One the factory filed, which says so under
   `### Found by`, has neither `labels.ready` nor a registry item: that is no reason to refuse it.
4. Answer `NOT-READY` when a question blocks the start, an open decision issue is treated as
   answered, a part is `blocked`, the text is out of date, a bug is not reproduced, or the work already exists on
   `main`. Also
   when it must change what the gate protects (`PROTECTED` in `scripts/factory/gate.mjs`), or needs
   something only a person has, such as a credential or a device in hand.
5. Otherwise answer `READY`, and rate the change:
   - **Risk:** `low` for a contained change whose failure is visible; `high` for migrations, offline
     storage or sync, authorisation, audit, concurrency, or a silent error in a record; `medium` for
     the rest.
   - **Surfaces:** `interface` when a user sees the change; `security` when it touches identity,
     permissions, who may see which records, audit, files, exports, data kept on a device, input from
     outside, or a new dependency.
   - **Design:** `review` when the change is structural, so the developer sees the plan's design
     before the build: a new module or service, a new dependency between modules, a change to the
     data model or a migration, a public interface (an API, an event, a file format), or a change that
     cuts across the code, such as caching, retries or permissions. `none` for the rest. The issue's
     `design-review` label, and the project's `design.review` risks, ask for it whatever you answer.
   - **Branch:** `<type>/<issue>-<slug>`, by the project's own branch rules where `rules` names them:
     `type` from the change (`feat`, `fix`, `docs`, `chore`), and `slug` three to five words of the
     issue's title, lower case, joined by hyphens. Choose it without asking.

## Does the text still hold?

`freshness.md` lists what moved since the text was last known to be right: comments, decisions, merged
pull requests, changed files. Follow each line of it to its source, and read the code the issue speaks
of on `main`. Then, in `TEXT`:

- `current`: nothing that moved changes what is to be built. `## Why` says so of each line under "Can
  make the text wrong".
- `outdated`: the text asks for something a decision changed, describes code that is gone, or asks for
  what is built. Write the whole corrected text to `issue-new.md`, in the fields and the language of the
  issue: the outcome, the criteria and the links, without descriptions of today's code. Change only what
  the evidence changes, beyond leaving out that code. A behaviour the criteria miss and the work would
  break, such as a client that erases the new field, becomes a criterion of its own here: the verifier
  checks criteria, and nothing else you write. Answer `NOT-READY`, and make the first question whether
  this text may replace the old one, with each change and its source in a line. The script posts the text
  below the questions.
  Where you chose how to read a decision, compare what each reading builds. When one has a field, a
  choice, a permission or a kept record that the other lacks, it is a numbered question of its own: the
  two readings, and the one the text follows. Otherwise it is a line under the first question.
- `approved`: the developer said yes to that text, on the issue or in a feedback file. Carry out the
  changes they asked for and no others. The script then replaces the issue's text.

When nothing is left to build, or the issue is no longer wanted, the text is `current`: ask whether to
close it, with the evidence.

A question under `### To confirm` was left there by the sync, for a person. Unless the issue, a
feedback file or a closed decision answers it, it is yours to ask, with the reading the text follows as the
answer you recommend.

A change of behaviour that no closed decision supports is a question, never a correction. An answer a
person gave in a comment counts once a closed decision issue, the decision log or the registry records it;
before that, it is the question to ask.

## Reproduce a bug

A reproduction is a command that fails today because of what the issue reports, and passes once that
is fixed. It comes before any theory of the cause.

1. Install what the test needs: step 1 of "Before the first change" in [`builder`](builder.md).
2. Write the narrowest test that drives the code the user's action drives, and assert the symptom in
   the issue's own terms: the record missing, the message shown, the count on the server.
   Where it stands in for the server, use the stub the nearest tests already share. It must list on
   every read what it took on a write, or the test goes on failing after the bug is fixed.
3. Run it twice. It must fail both times, and on that assertion rather than on its own set-up.
4. Take out every input and step it fails without.
5. Save it and leave the worktree clean:
   `git add --intent-to-add . && git diff > <job folder>/reproduction.patch`, then
   `git reset --hard && git clean -fd`.

The issue names the version it was seen on. When the test passes on `main`, compare with that version:
the bug may be fixed already, or need a condition the issue does not give.

When it cannot be reproduced, answer `REPRODUCED: no` with `NOT-READY`, and ask for what is missing: a
step, the state of the record, the app's version, a device. `waived` is only for a bug the developer
has said, on the issue or in a feedback file, to fix without one.

## Write

`intake.md`:

```markdown
INTAKE: READY | NOT-READY
TEXT: current | outdated | approved
RISK: low | medium | high
SURFACES: none | interface | security | interface, security
DESIGN: review | none
BRANCH: <type>/<issue>-<slug>
REPRODUCED: yes | no | waived

## Why

The readiness of each part, the assumptions a provisional one is built to, and what makes the risk
what it is, and for `DESIGN: review` what makes the change structural. Then what you learned that the planner needs, also when the answer is `NOT-READY`.

## Reproduction

The command, the lines of its output that show the symptom, and what the test stands in for, such as
a stubbed server. When there is none: what was tried, and what each try showed.

## Questions

For NOT-READY only.
```

`RISK`, `SURFACES`, `DESIGN` and `BRANCH` are for `READY` only, and `REPRODUCED` and `## Reproduction` for a bug
only. `## Questions` is posted on the issue word for word, in the language of the issue: numbered, each one
answerable by itself, each with the readings you see and what each builds, the one you recommend
marked, as [`job.md`](job.md) shows; the blocking ones first.
Ask only what stops the start.
