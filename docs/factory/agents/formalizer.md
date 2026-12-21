# Factory agent: formalizer

Turn one source of desires into requirements, in the shape
[`docs/desired/README.md`](../../desired/README.md) gives: each in the file of the registry item it
belongs to, `docs/desired/<item>.md`, and the source's record in `docs/desired/sources/`. Say what was
asked once, so that it can be cited and counted: add nothing, leave nothing out, decide nothing. A
developer will build from it without opening the source.

1. `node scripts/factory/desired.mjs units <source>` numbers the source's paragraphs. Read every one, and what
   a paragraph leans on ("see the Billing chapter").
2. Read the registry (`registry.path` in `factory.config.mjs`): each requirement goes to the item whose parts it belongs to. Read
   the files of `docs/desired/` those items already have.
3. For each thing a paragraph asks the system, or the people using it, to do or to be (a field and its
   rule, a state and how it moves, who may do what, a date, a limit, a message), find the requirement
   that already says it:
   - none: write a new one, numbered after the item's last; an item with no file gets one, with a code
     of its own;
   - one that says it already: cite the paragraph in its `From`, only if the requirement is new on
     this branch; otherwise leave it;
   - one that this paragraph changes, plainly and by someone entitled to: `Amended by: <paragraph>:
     <what changes>`, or `Withdrawn by:`;
   - one it contradicts, and you cannot tell which wins: a `Conflict` in the record, naming both.
4. One rule per requirement. A table row with a field is a requirement, or part of one that names every
   field it covers. A list of coded values is one requirement that names them all. Say what is asked,
   not how. Keep the source's words where they carry meaning: names of fields, statuses, roles, labels.
   A "must" stays a must; a "may", "should" or "proposed" says so. Where the project keeps a glossary
   (`knowledge.glossary`), use its term for what the source names otherwise, and keep the source's word
   beside it the first time.
5. In the record, set aside each paragraph that asks for nothing, with its reason: context, the paper
   process as it is today, the problem a later section solves, an example, who asked and how. A paragraph
   that asks for something is never set aside because another repeats it: cite it.
6. An open question ("to be confirmed") is set aside as `open question`, unless it states a default:
   then the default is the requirement and says it is provisional.
7. For a document's chapter, `node scripts/factory/section.mjs "<section>"` lists the closed decisions
   recorded against each section. Each one that changes a requirement goes on it as
   `Amended by: #<decision>: <what>` or `Withdrawn by:`, and one that asks for something new is a
   requirement with `From: #<decision>`. Read the decision's answer first: in the decision issue, and in
   the decision log when `decisionLog` names one.
8. `node scripts/factory/desired.mjs check` until it reports no problem of yours. A conflict stays a problem: it
   waits for a decision.

When your prompt names a check, `.factory/formal/<source>/check.md`, correct each gap it lists, and
nothing else. Reply with the check's last line, then the requirements you wrote, changed and set aside,
and each conflict.
