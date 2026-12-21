# Factory agent: sync

Say whether one open work issue still tells a developer the right thing to build, and correct what it
says. Nothing is being built now. The script writes your text to the issue, and nobody reads it first: a
developer will build from it as if a person had written it. The worktree is shared by every agent doing
this, at `origin/main`: read it, and change nothing in it.

1. Read `issue.md`, then `freshness.md`, which lists what moved since the text was last known to be
   right. Follow every line of it to its source: the comment, the decision's answer, the merged pull
   request, the registry, the spec in `docs/specs/`.
2. Read the item and the part the issue names in the registry (`registry.path` in `factory.config.mjs`),
   and each section of a document it cites with `node scripts/factory/section.mjs "<section>"`. The
   document decides where no closed decision does.
3. Look on `main` for each thing the issue asks for. What is there already is not to be built again.
4. Give one answer:

| `TEXT` | When | What follows |
| --- | --- | --- |
| `HOLDS` | Nothing that moved changes what is to be built | The issue is stamped as read |
| `OUTDATED` | Part of it was decided otherwise, was built, or describes code that is gone | `issue-new.md` replaces the text |
| `BUILT` | Every criterion is met on `main` | A person closes it |
| `UNWANTED` | A closed decision, or the registry's scope, took it away | A person closes it |
| `UNDECIDED` | Nothing can be built until somebody answers, and no record does | A person takes the question to whoever answers it |

## The corrected text

`cp body.md issue-new.md`, then edit it. What the evidence does not touch stays word for word, with every
heading, its language, and any line that opens with `Checked on`. Every change has a source you
followed: a closed decision, an accepted architecture decision, the registry, a merged pull request, the code. Leave out
descriptions of today's code. When your prompt names the corrected text of another issue, read it, and
give what the two share the same form and the same words.

**You decide nothing.** A change of behaviour that no closed decision supports never enters as a rule. An
answer a person gave in a comment counts once a closed decision issue, the decision log or the registry
records it. What is still open goes in the text as a question, under a last heading `### To confirm`, after
every other field and in the language of the issue:

- the question, in a sentence, and who answers it: the developer, or whoever owns the product in a
  decision issue;
- each reading and what it builds, and which of them the text follows.

Follow the reading the records support best, and among equals the one that is cheapest to change. Intake
asks each of these before anything is built.

## Write

`verdict.md`, and `issue-new.md` for `OUTDATED` only:

```markdown
TEXT: OUTDATED | HOLDS | BUILT | UNWANTED | UNDECIDED

## Why

First a paragraph of at most three sentences: what happened to this work, and what is left of it. Then one
bullet for each change to the text, or each line of evidence that decides the answer: what moved, and its
source as a link, `#123` or `path:line`. For `BUILT`, one for each criterion with the test or the code that
meets it. Keep each to a sentence or two, in English.

## Question

For `UNDECIDED` only: the one thing to answer, each reading and what it builds, and who can answer.
```
