# The work issue

What the factory reads in an issue, and the GitHub issue forms that give it. The factory builds from the
issue's text as a developer would: it needs the outcome, the acceptance criteria, and where the work comes
from. Anything else a project's form asks for is kept, and the sync never drops a heading.

## The fields the scripts read

Their headings are in `issueFields` of `factory.config.mjs`. A form's field becomes a `### <label>`
heading in the issue's body, which is what the scripts look for.

| Field | Default heading | Read by | What it holds |
| --- | --- | --- | --- |
| `sources` | `Source references` | the freshness check, the sync | The sections of the documents of desires the work builds, one per line, as `Chapter > Section` |
| `item` | `Registry item` | the freshness check | The id of the registry item it builds |
| `part` | `Registry part` | the freshness check | The name of the registry part it builds, as the registry writes it |

Two headings belong to the factory, and an issue form never asks for them:

- `### To confirm`, last in the body: questions the sync could not settle, for intake to ask;
- `### Found by`: on a bug the factory filed, where it was found and in which job.

The freshness check stamps the body's last line with `Checked on <date> <time> UTC, <commit>.`: leave it
where it is.

## The fields the agents read

These have no fixed heading: intake, the planner and the verifier find them in any form, in the issue's
language.

- **The outcome:** what a user can do once it is built, and why.
- **Acceptance criteria:** numbered (`AC-01`), each observable and testable. The verifier checks these and
  nothing else, so a behaviour that must not break is a criterion of its own.
- **Done when:** for technical work with no user-facing outcome, the list that replaces the criteria.
- **Blockers:** the issues that must close first, as `#n`.

## An example form

`.github/ISSUE_TEMPLATE/work.yml`:

```yaml
name: Work
description: Something to build, ready for planning
labels: []
body:
  - type: textarea
    id: outcome
    attributes:
      label: Outcome
      description: What a user can do once this is built, and why it matters.
    validations:
      required: true
  - type: textarea
    id: criteria
    attributes:
      label: Acceptance criteria
      description: Numbered AC-01, AC-02…, each one observable and testable.
      value: |
        - [ ] AC-01:
    validations:
      required: true
  - type: input
    id: item
    attributes:
      label: Registry item
      description: The id of the item in the registry.
  - type: input
    id: part
    attributes:
      label: Registry part
      description: The part's name, as the registry writes it.
  - type: textarea
    id: sources
    attributes:
      label: Source references
      description: The sections of the documents this builds, one per line, as "Chapter > Section".
  - type: textarea
    id: blockers
    attributes:
      label: Blockers
      description: The issues that must close first, as #n.
```

## The bug form

The tester files bugs with these headings, in the issue's language. A project with a bug form of its own
uses its headings in `docs/factory/agents/tester.md`.

```markdown
[Bug]: <what goes wrong, for whom>

### Observed behaviour
### Expected behaviour
### Safe reproduction
### Affected component
```
