# What the system does today

One file per item of the registry (`registry.path` in `factory.config.mjs`, shaped as
[`registry.md`](../factory/registry.md)), named after its `id`. It states the behaviour of `main` as
requirements and scenarios, each with its source and the tests that prove it. Write it in the language of
the business.

It exists because the other records each answer another question, and none says what the result of all of
them is now:

| Question | Read |
| --- | --- |
| What was asked for | [`docs/desired`](../desired/README.md), from the documents of desires and later batches. It holds wherever no decision says otherwise |
| What was decided since | The closed decision issue, and the decision log when the project keeps one. It beats what was asked |
| What the system does today | The spec here |
| What to change next | The work issue |

`node scripts/factory/section.mjs "<section>"` shows a document's section with its decisions.

**A spec decides nothing.** To know what is wanted, read what was asked and the decisions; where the spec
differs from them, that is work not built yet, or a defect. The spec never justifies keeping a behaviour
they changed.

## When it changes

In the pull request that changes the behaviour, and in no other. The spec's diff is how a reviewer reads
the change in behaviour: a requirement added, rewritten or removed. A pull request that changes none
leaves the spec alone, and one that changes a decision not yet built leaves it alone too.

There is no campaign to write them all. An issue that changes the behaviour of an item writes the
requirements it touches, and the file when there is none. Describe what is there after reading the code
and running its tests, never what the sources say should be there.

## The shape

The shape is OpenSpec's, without its tools:

```markdown
# <the item's title>

### Requirement: <the rule, as a name that stays>

<What the system does, in a sentence or two, without naming code.>

Source: INV-003; #31
Instead of the source: <what was asked and this does not do, and the decision or issue, when they differ>
Proofs: InvoiceTests.ACreditNoteCoversTheWholeInvoice; invoice-view.test.tsx › says what is missing

#### Scenario: <the case>

- **GIVEN** <the state>
- **WHEN** <what happens>
- **THEN** <what is observed>
```

- `Source` is a requirement of what was asked for, as [`docs/desired`](../desired/README.md) states it:
  `INV-003`. Until the item has its desired requirements, a heading of a document, "Chapter > Section". A
  closed decision issue, `#31`, may stand beside either.
- `Instead of the source` is there only when the behaviour differs from what was asked.
- `Proofs` are tests that fail when the requirement stops being true: `Class.Method` for a test named by
  its method, `file › title` for one named by its title. `config.proof` says how each is run.

`node scripts/factory/check-specs.mjs` checks the shape, that each cited heading and requirement exists,
and that each test exists. A test renamed or removed therefore asks for the spec in the same pull request.
`node scripts/factory/check-specs.mjs --changed` lists the requirements whose tests the branch touches,
for whoever writes or reviews it to read against the change. `node scripts/factory/proof.mjs` runs them.
