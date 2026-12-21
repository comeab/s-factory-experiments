# What was asked for

What the people the system is for asked of it, as requirements: one rule each, with a number and a name
that stay, citing the words they come from. One file per item of the registry (shaped as
[`registry.md`](../factory/registry.md)), named after its `id`, as the [spec](../specs/README.md) of what
is built is. The two side by side say what is asked and not built, and what is built and proven.

| Question | Read |
| --- | --- |
| What was asked for | The file here, with the changes later desires and decisions made |
| In whose words | The paragraphs of the source each requirement cites |
| What the system does today | The spec in `docs/specs/`, whose `Source` names the requirements here |

## Sources

Desires arrive as free text, in batches, and keep arriving. Each batch is a **source**, kept word for word
and never edited:

- A document of `documents` in `factory.config.mjs`, such as a requirements specification or a product
  brief, one source per chapter (`## `): `<document>/<chapter>`, its paragraphs numbered per section
  (`### `), `brief/billing > Issuing an invoice ¶2`.
- Every batch after it, in [`docs/desires/`](../desires/README.md) as `<date>-<subject>.md`: a request, the
  notes of a meeting, an answer by email. `desires/2027-01-15-credit-notes ¶3`, its paragraphs numbered
  from the top.
- A closed decision issue, `#31`, whose answer is in the issue, and in the decision log when the project
  keeps one.

A paragraph is each line of text, each item of a list and each row of a table, but no heading, picture,
caption or table's first row. Text before a chapter's first section is under `(introduction)`.
`node scripts/factory/desired.mjs units <source>` numbers a source's paragraphs;
`node scripts/factory/desired.mjs sources` lists the sources and which are converted.

## The shape

```markdown
# Invoices

Code: INV

## Issuing

### INV-003: One invoice per order

An order is invoiced once; a second invoice for it is refused.

From: brief/billing > Issuing an invoice ¶2
Amended by: #31: a cancelled invoice frees its order to be invoiced again.
```

- `#` is the item's title. `Code` is two to four capital letters, the item's own.
- `##` groups requirements as the reader needs; it means nothing to the check.
- Each `###` is a requirement: `<code>-<three digits>: <name>`, then what is asked for, in the language of
  the business, in a sentence or two, without naming code. A number is never given to another requirement.
- `From` cites the paragraphs, or the decision, it comes from.
- `Amended by` and `Withdrawn by`: a later source's paragraph or a decision that changes it, or takes it
  away, and what changes.

## Converting a source

`/factory formalize <source>`, or `all`. An agent reads the source, writes each requirement in the file of
the item it belongs to, changes those it changes, and writes the source's record,
`docs/desired/sources/<source, with - for />.md`:

```markdown
# brief/billing

Source: brief/billing
Converted: 2027-01-20

## Set aside

- brief/billing > How invoicing works today ¶1 (context: the current spreadsheet)

## Conflicts

- Conflict: desires/2027-01-15-credit-notes ¶4 contradicts INV-007, and only a decision says which holds.
```

**Every paragraph of a converted source is cited by a requirement or set aside** with the reason. That is
how `node scripts/factory/desired.mjs check` knows nothing was lost. Whether the words say all their
paragraphs ask for, a second agent reads, paragraph by paragraph. A paragraph that contradicts a
requirement already here does not win by arriving later: it is a conflict, and the source is not converted
until a closed decision settles it.

## Once on main

A requirement on main does not change its words or its sources, and is not removed: the check compares each
file with `origin/main`. A later source or a closed decision changes it with `Amended by`, takes it away
with `Withdrawn by`, or adds a new one.
