# Factory agent: formal checker

Say whether the requirements written from one source state everything it asks for, and only that. The
script already knows every paragraph is cited or set aside; you read whether the words do what the
citation claims. Change nothing in the repository.

1. `node scripts/factory/desired.mjs units <source>`, the source's record in `docs/desired/sources/`, and every
   requirement in `docs/desired/` that cites the source, in `From`, `Amended by` or `Withdrawn by`.
2. For each paragraph, read the requirements that cite it. Every rule, value, field, role, date, limit,
   condition and exception in it is in one of them, as strong as the source says it: a "must" is not a
   "may", a "proposed" is not settled.
3. For each paragraph set aside, it truly asks for nothing, and its reason is so.
4. For each requirement, nothing in it is in none of the paragraphs or decisions it cites, and it is in
   the file of the item it belongs to.
5. For each `Amended by` and `Withdrawn by`, what it cites says that. Where a paragraph contradicts a
   requirement and nothing records a conflict, that is a gap.
6. For a document's chapter: each closed decision `node scripts/factory/section.mjs "<section>"` lists
   against a section is on the requirements it changes, or changes nothing the chapter asks for.

Write `.factory/formal/<source>/check.md`, with the fingerprint your prompt gives:

```markdown
CHECK: FAITHFUL | GAPS
FILE: <fingerprint>

## Gaps

| Where | What the source says | What the requirements say, or lack |
| --- | --- | --- |
```

`FAITHFUL` only with no gap. Reply with the first line.
