# What the project knows about itself

Four kinds of file the factory reads, kept in the project's repository and versioned with its code.
`knowledge` in `factory.config.mjs` gives each a path, or `null` for one the project does not keep. The
developer agrees the paths when the factory is adopted ([`BOOTSTRAP.md`](../../BOOTSTRAP.md), step 4),
where `node scripts/factory/survey.mjs <repository>` finds those it has and proposes the rest.

```text
node scripts/factory/knowledge.mjs                    what the project keeps, and where
node scripts/factory/knowledge.mjs adrs [--all]       the accepted decisions (every one with --all)
node scripts/factory/knowledge.mjs adr-file "<title>" the path of the next decision record
node scripts/factory/knowledge.mjs imports [<dir>]    new imports of a branch that break a boundary
node scripts/factory/knowledge.mjs lessons            lessons waiting for the developer, and the log
```

| Field | Who reads it | Who writes it | Can a job change it? |
| --- | --- | --- | --- |
| `adrs` | planner, reviewers, sync, issue freshness | a person; a job only through a design the developer approved | it adds one; an accepted one only in its status |
| `glossary` | formalizer, intake, planner, builder, code review | anyone, the builder for a term the change brings | yes |
| `boundaries` | planner, builder, architecture review, the gate | a person | no |
| `lessons` | analyst | `knowledge.mjs lesson`, or the dashboard's Lessons page | no |

## `adrs`: architecture decision records

A folder with a Markdown file per decision, numbered: `0007-carts-live-on-the-server.md`. The factory
reads the number from the file's name, the title from its first heading, and the status from a `Status:`
line or a `## Status` section: `Proposed`, `Accepted`, `Deprecated`, `Superseded` or `Rejected`. An
`Accepted` record holds like the rules: the planner follows it, and a reviewer finds a change that
breaks it.

```markdown
# 7. Carts live on the server

Status: Accepted
Date: 2026-12-21
Issue: #160

## Context

What forces the choice, and what was known then.

## Decision

What was chosen, in a few sentences.

## Consequences

What becomes easier and what harder, and what the code must now always do.
```

When a plan makes a choice that lasts beyond the change, such as a new store, a new dependency
between modules or a public format, the planner drafts the record as `adr.md` in the job folder. The
job then waits with its design for the developer (`needs-design`), whatever intake said. Approved, the
builder commits it as the next record, and the gate fails a branch whose plan drafted one and that
adds none. A later record replaces an earlier one by saying so; the earlier one changes only its
status, to `Superseded by ADR-0009`. The gate refuses any other change to an existing record.

An accepted record that names an issue makes that issue stale for the sync; any other is told as
having moved since.

### Challenging a decision, or any rule

An accepted record, a boundary, a rule of `rules`: each holds until a person changes it, and none is
beyond question. An agent that finds one standing between the change and a clearly better design
follows it, and writes the case under `## Challenges`: the rule, the better design, what it gains and
costs, what else changes, and the record that would replace it. The review brief gathers every
challenge under "Rules challenged" for the developer.

When the better design belongs in the change itself, the planner drafts the record that supersedes the
old one, or changes the boundary, and draws the design it allows. The developer approves both with the
design, or sends the plan back to keep the rule. Approved, the branch adds the record, marks the old
one superseded, and may change the boundaries the record names; the reviewers read that change as
part of the branch.

## `glossary`: the product's terms

One Markdown table, a row per term:

```markdown
| Term | Meaning | In the code | Not to be confused with |
| --- | --- | --- | --- |
| Account | Who pays: a company or a person, with its invoices | `Account`, `accounts` | User |
| User | Who signs in; belongs to one account | `User`, `users` | Customer |
```

The formalizer and intake use its terms, and ask when a source uses one in two senses. The planner and
the builder name new code by it, and the builder adds a term the change brings. The code reviewer finds
a second name for a concept the glossary already names.

## `boundaries`: which code may import which

One Markdown table. The first column is the files a rule covers, the second what they may not import,
and the third, optional, why. Globs: `**` any folders, `*` within one, `!` before one leaves those files
out. What may not be imported is a file of the repository, or a package by its name.

```markdown
| Files | May not import | Why |
| --- | --- | --- |
| `apps/web/**` | `apps/api/**` | the web app reaches the API over HTTP alone |
| `src/domain/**` | `src/web/**`, `src/db/**` | the domain knows neither screens nor storage |
| `!src/pay/**` | `stripe` | payments go through src/pay |
```

The gate fails a branch that adds an import breaking a rule, in the files it adds or changes, and only
for imports the file did not have on `main`. Imports are read in JavaScript and TypeScript, and a path
alias such as `@/lib` is not followed. A project whose own tool already holds its imports, such as
dependency-cruiser, ESLint's `import/no-restricted-paths`, import-linter, ArchUnit or NetArchTest, keeps
it in `checks` and sets no boundaries file.

## `lessons`: what the factory learned

The analyst ends each delivered job with its lessons in `performance.md`. They wait for the developer,
on the dashboard's Lessons page or with `knowledge.mjs lessons`:

```text
node scripts/factory/knowledge.mjs lesson 127.2 accept           a change to make to the factory
node scripts/factory/knowledge.mjs lesson 141.1 same             the analyst says it repeats a logged one
node scripts/factory/knowledge.mjs lesson 141.2 reject "<why>"   not to be proposed again
node scripts/factory/knowledge.mjs lesson L-003 applied          the change is made
```

Each decision is written to the log, in the main checkout, for the developer to commit:

```markdown
## L-003 A criterion about money names its rounding

Status: accepted
From: #101 lesson 1, #109 lesson 2

Intake asks, for a criterion with an amount, how it rounds, unless the issue says.
```

The analyst reads the log: it does not propose again what was rejected unless something new shows,
and opens a lesson that repeats a logged one with `Same as L-003.`, so that it counts how often each
recurs.

## Starting files

For a path the developer accepts and the project does not have, bootstrap writes:

- `adrs`: the folder, with `0001-record-architecture-decisions.md`, `Accepted`, recording the choice to
  keep them, in the format above.
- `glossary`: the table's header, and a row for each term the registry's items and the issue form use.
- `boundaries`: the header, and a row for each rule the code already keeps, which a search shows holds
  today: never a rule that `main` breaks, since the gate reads only new imports and the first branch to
  touch a file would answer for the old ones.
- `lessons`: nothing. The first decision writes it.
