# The registry

What is to be built, item by item: the areas of the product, what each covers, and how ready each part of
it is to build. Planning keeps it; the factory reads it and never writes it. It lives at `registry.path` in
`factory.config.mjs`, `requirements/registry.yaml` by default, and changes only by pull request.

Its item ids name everything else: the spec of what is built (`docs/specs/<id>.md`), what was asked for
(`docs/desired/<id>.md`), and the groups of the dashboard's map (`groups` in the config).

## The shape

```yaml
# What the product is to do, and how ready each part is to build.
items:
  - id: invoices
    title: Invoices
    scope: now
    sources:
      - Billing > Issuing an invoice
      - Billing > Credit notes
    parts:
      - name: Issue an invoice from an order
        state: ready
        decisions: [12, 31]
      - name: Credit note against a paid invoice
        state: provisional
        decisions: [40]
        assumption: >-
          A credit note covers the whole invoice; partial credit waits for #40.
      - name: Invoices in a second currency
        state: blocked
        decisions: [44]
```

The script reads this one shape, with exactly these indents, and no other YAML:

- **Items** open with `  - id:` at two spaces. `id` is kebab-case, stable, never reused.
- **Item fields** sit at four spaces: `title`, `scope` (`now`, `later`, `out` or `undecided`), and any
  other one-line field the project wants, which the scripts carry along.
- **`sources`** lists, at six spaces, the headings of the documents of desires the item builds, as
  `Chapter > Section`, exactly as the headings read. `node scripts/factory/section.mjs "<section>"`
  finds them.
- **`parts`** lists, at six spaces, what is built in steps. Each part has `name`, `state` and
  `decisions`, at eight spaces:
  - `state`: `ready` (settled, build it), `provisional` (build it to its `assumption`, which may change),
    `spike` (find something out, build nothing that stays) or `blocked` (do not build);
  - `decisions`: the decision issues that settled or still hold the part, as `[n, n]`;
  - `assumption`: for a `provisional` part, what is built until its decision closes.
- A field's text may go on below it, deeper than the field, after `>-`.
- A line that opens with `#` is a comment.

## How the factory uses it

- **Intake** reads the part an issue builds: a `blocked` part stops the job, a `provisional` one is built
  to its assumption, and the plan states it.
- **The sync and the freshness check** compare an issue with the registry as it was when the issue was
  written: a part that changed state, an assumption rewritten or a part gone makes the issue worth reading
  again.
- **The formalizer** files each requirement in the item it belongs to, and the check refuses a file of
  `docs/desired/` or `docs/specs/` whose name is no item's id.
- **The dashboard** shows each item's parts by state, beside its specs and what was asked for.

A project with no registry yet starts one with an item per area of the product and a part per piece of
work already planned. Everything the factory does with requirements needs it; the pipeline from issue to
pull request does not.
