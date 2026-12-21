import assert from "node:assert/strict";
import { test } from "node:test";
import { filesOfProof, parseSpec, problems } from "./check-specs.mjs";
import { headingsOf } from "./sources.mjs";

const SPEC = `# Projects

### Requirement: One owner per project

A project has one owner.

Source: Projects > Role; #14
Proofs: ProjectTests.ASecondOwnerIsRefused; ProjectView.test.tsx › says "no"

#### Scenario: a second owner

- **GIVEN** a project with an owner
- **WHEN** another owner is added
- **THEN** it is refused
`;
const tests = {
  "apps/server/ProjectTests.cs": "public async Task ASecondOwnerIsRefused()",
  "apps/web/ProjectView.test.tsx": 'it("says \\"no\\"", () => {',
};
const around = {
  headings: [
    ...headingsOf("# Brief\n## Projects\n### Role\nText.\n", "brief"),
    ...headingsOf("# Notes\n## Tasks\n### Due dates\nText.\n", "notes"),
  ],
  ids: ["projects"],
  files: Object.keys(tests),
  read: (path) => tests[path],
  formal: ["PR-001"],
};
const check = (text, path = "docs/specs/projects.md") => problems(path, text, around).join("\n");

test("a requirement has its words, its source, its tests and a whole scenario", () => {
  assert.equal(check(SPEC), "");
  assert.equal(check(SPEC.replace("Projects > Role", "PR-001")), "");
  assert.equal(check(SPEC.replace("Projects > Role", "notes/Tasks > Due dates")), "");
  const [requirement] = parseSpec(SPEC);
  assert.equal(requirement.name, "One owner per project");
  assert.deepEqual(requirement.scenarios[0].steps, ["GIVEN", "WHEN", "THEN"]);
});

test("says what is missing or no longer there", () => {
  for (const [from, to, says] of [
    ["ASecondOwnerIsRefused", "ASecondIsLost", /test that is gone: ProjectTests.ASecondIsLost/],
    ['says "no"', "says yes", /test that is gone/],
    ["Projects > Role", "Projects > Gone", /neither a heading/],
    ["Projects > Role", "notes/Projects > Role", /neither a heading/],
    ["Projects > Role", "PR-002", /requirement of docs\/desired that is not there: PR-002/],
    ["Source: Projects > Role; #14\n", "", /no Source/],
    [/Proofs.*\n/, "", /no Proofs/],
    ["A project has one owner.", "", /does not say/],
    ["- **WHEN** another owner is added\n", "", /needs GIVEN, WHEN, THEN/],
    ["Requirement: ", "Req: ", /must open with/],
    [/#### .+/s, "", /no #### Scenario/],
  ]) {
    assert.match(check(SPEC.replace(from, to)), says);
  }
  assert.match(check(SPEC, "docs/specs/other.md"), /no item with this name/);
  assert.match(check(`${SPEC}\n${SPEC}`), /is there twice/);
  assert.match(check("# Projects\n"), /has no "### Requirement/);
});

test("a proof leads to its file", () => {
  const found = (proof) => filesOfProof(proof, around.files, around.read);
  assert.deepEqual(found("ProjectTests.ASecondOwnerIsRefused"), ["apps/server/ProjectTests.cs"]);
  assert.deepEqual(found("ProjectTests.ASecond"), []);
  assert.deepEqual(found("something else"), []);
});
