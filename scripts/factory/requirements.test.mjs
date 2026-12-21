import assert from "node:assert/strict";
import { test } from "node:test";
import { configure } from "./config.mjs";
import { parse } from "./dashboard/markdown.js";
import { problemsFor, stepOf } from "./formalize.mjs";
import {
  fromPlaywright,
  fromTrx,
  fromVitest,
  layerOf,
  proofSection,
  requirementsOf,
  resultOf,
  runsFor,
  statusOf,
  touchedBy,
} from "./proof.mjs";
import { askedOf, groupsOf, mapOf } from "./requirements.mjs";

// A repository with a .NET server, a web app, a shared package and browser tests.
configure({
  proof: {
    roots: ["server", "web", "packages", "tests"],
    layers: [
      ["domain", "Domain", /^server\/tests\/Shop\.Domain\.Tests\//],
      ["server", "Server", /^server\/tests\//],
      ["web", "Web app", /^web\//],
      ["shared", "Shared", /^packages\//],
      ["e2e", "End to end", /^tests\/e2e\//],
    ],
    runOf(file) {
      if (file.endsWith(".cs")) {
        const project = file.split("/").slice(0, 3).join("/");
        return { key: project, kind: "dotnet", where: project, item: file };
      }
      if (file.startsWith("tests/e2e/")) return { key: "e2e", kind: "playwright", where: ".", item: file };
      const where = file.split("/").slice(0, 1).join("/");
      return { key: where, kind: "vitest", where, item: file.slice(where.length + 1) };
    },
  },
  documents: [{ id: "brief", path: "docs/brief.md" }],
  groups: [
    ["stage", "Plan", "Projects and their tasks", ["projects", "tasks"]],
    ["band", "Platform", "What everything stands on", ["notifications"]],
  ],
});

const SPEC = (extra = "") => `# Projects

### Requirement: One owner per project

A project has one owner.

Source: Projects > Role in the product; #14
Proofs: ProjectPipelineTests.ASecondOwnerIsAConflict; ProjectView.test.tsx › shows the owner

#### Scenario: a second owner

- **GIVEN** a project with an owner
- **WHEN** another owner arrives
- **THEN** it is refused
${extra}`;
const TEST_FILES = {
  "server/tests/Shop.Api.Tests/ProjectPipelineTests.cs":
    "public void ASecondOwnerIsAConflict() {}",
  "web/src/ProjectView.test.tsx": 'it("shows the owner", () => {});',
};
const filesWith = (spec) => {
  const all = { ...TEST_FILES, "docs/specs/projects.md": spec };
  return {
    read: (path) => all[path],
    tests: Object.keys(TEST_FILES),
    specs: ["docs/specs/projects.md"],
  };
};

test("each runner's report says, test by test, whether a cited one passed, skipped or failed", () => {
  const server = fromTrx(
    '<UnitTestResult testName="Shop.Api.Tests.ProjectPipelineTests.ASecondOwnerIsAConflict" outcome="NotExecuted" />' +
      '<UnitTestResult testName="Shop.Api.Tests.ProjectPipelineTests.ASecondOwnerIsAConflictToo" outcome="Failed" />',
  );
  const web = fromVitest({
    testResults: [
      {
        name: "/repo/web/src/ProjectView.test.tsx",
        assertionResults: [
          { title: "shows the owner", fullName: "ProjectView shows the owner", status: "passed" },
        ],
      },
    ],
  });
  const e2e = fromPlaywright({
    suites: [
      {
        title: "projects.spec.ts",
        file: "projects.spec.ts",
        specs: [],
        suites: [
          {
            title: "Projects",
            specs: [
              { title: "archives", file: "projects.spec.ts", tests: [{ status: "unexpected" }] },
            ],
          },
        ],
      },
    ],
  });
  const records = [...server, ...web, ...e2e];
  // A method whose name starts another's is not that other one.
  assert.equal(resultOf("ProjectPipelineTests.ASecondOwnerIsAConflict", records), "skipped");
  assert.equal(resultOf("ProjectView.test.tsx › shows the owner", records), "passed");
  assert.equal(resultOf("projects.spec.ts › archives", records), "failed");
  assert.equal(resultOf("ProjectView.test.tsx › is gone", records), "not run");
  assert.equal(statusOf(["passed", "passed"]), "proven");
  assert.equal(statusOf(["passed", "skipped"]), "not proven");
  assert.equal(statusOf(["not run"]), "not proven");
  assert.equal(statusOf(["skipped", "failed"]), "failed");
  assert.equal(statusOf([]), "not proven");
});

test("a requirement's tests are placed in their layer, and run once per run the config gives", () => {
  assert.deepEqual(
    [
      "server/tests/Shop.Domain.Tests/A.cs",
      "server/tests/Shop.Api.Tests/B.cs",
      "web/src/c.test.tsx",
      "packages/forms/src/e.test.ts",
      "tests/e2e/f.spec.ts",
      "docs/g.md",
    ].map(layerOf),
    ["domain", "server", "web", "shared", "e2e", null],
  );
  const [requirement] = requirementsOf(filesWith(SPEC()));
  assert.deepEqual(
    requirement.proofs.map(({ layer }) => layer),
    ["server", "web"],
  );
  assert.deepEqual(runsFor([requirement]), [
    {
      kind: "dotnet",
      where: "server/tests/Shop.Api.Tests",
      items: ["ProjectPipelineTests.ASecondOwnerIsAConflict"],
    },
    { kind: "vitest", where: "web", items: ["src/ProjectView.test.tsx"] },
  ]);
});

test("a branch touches the requirements it writes or proves with a test it changes, and says which it removes", () => {
  const main = requirementsOf(filesWith(SPEC()));
  const same = requirementsOf(filesWith(SPEC()));
  assert.deepEqual(touchedBy(same, main, ["web/src/x.ts"]), { touched: [], removed: [] });
  assert.deepEqual(
    touchedBy(same, main, ["web/src/ProjectView.test.tsx"]).touched.map((one) => one.name),
    ["One owner per project"],
  );
  const rewritten = requirementsOf(
    filesWith(SPEC().replace("A project has one owner.", "A project has only one owner.")),
  );
  assert.equal(touchedBy(rewritten, main, []).touched.length, 1);
  const added = requirementsOf(
    filesWith(
      SPEC(
        "\n### Requirement: Archiving\n\nThe owner archives.\n\nSource: #1\nProofs: ProjectPipelineTests.ASecondOwnerIsAConflict\n",
      ),
    ),
  );
  assert.deepEqual(
    touchedBy(added, main, []).touched.map((one) => one.name),
    ["Archiving"],
  );
  assert.deepEqual(
    touchedBy([], main, []).removed.map((one) => one.key),
    ["projects: One owner per project"],
  );
});

test("checks.md shows each touched requirement beside main's, and asks for a reason when one is not proven", () => {
  const [one] = requirementsOf(filesWith(SPEC()));
  const proved = [
    {
      key: one.key,
      status: "not proven",
      proofs: [
        { proof: "a", layer: "server", result: "skipped" },
        { proof: "b", layer: "web", result: "passed" },
      ],
    },
  ];
  const main = { commit: "abc1234", requirements: [{ key: one.key, status: "proven" }] };
  const text = proofSection({ touched: [one], removed: [], proved, main });
  assert.match(text, /^## Requirements this change touches/);
  assert.match(
    text,
    /\| projects: One owner per project \| Server 1, Web app 1 \| proven \(abc1234\) \| \*\*not proven\*\*: skipped \|/,
  );
  assert.match(text, /Not proven on this branch: projects: One owner per project\. The verifier/);
  assert.match(
    proofSection({ touched: [one], removed: [], proved, main: null }),
    /\| not described \|/,
  );
  assert.equal(proofSection({ touched: [], removed: [], proved: [], main }), null);
  // The table is one the dashboard draws.
  assert.equal(parse(text).find((block) => block.type === "table")?.rows.length, 1);
});

test("the requirements page places every item, and shows a proof only for the commit it proved", () => {
  const groups = groupsOf(["projects", "something-new"]);
  assert.deepEqual(groups.find((one) => one.items.includes("projects"))?.name, "Plan");
  assert.deepEqual(groups.at(-1), {
    kind: "band",
    name: "Not placed yet",
    about: "New in the registry",
    items: ["something-new"],
  });
  const files = filesWith(SPEC());
  const all = {
    "requirements/registry.yaml":
      "items:\n  - id: projects\n    title: Projects\n    module: work\n    sources:\n      - Projects > Role in the product\n    scope: now\n    parts:\n      - name: One owner\n        state: ready\n        decisions: [14]\n",
    "docs/brief.md": "## A\n\n### B\n\n### C\n",
  };
  const snap = { ...files, commit: "abc1234", read: (path) => all[path] ?? files.read(path) };
  const key = "projects: One owner per project";
  const proof = (commit) => ({
    commit,
    at: "2026-12-20T00:00:00Z",
    services: true,
    requirements: [
      {
        key,
        status: "proven",
        proofs: [{ proof: "ProjectPipelineTests.ASecondOwnerIsAConflict", result: "passed" }],
      },
    ],
  });
  const map = mapOf(snap, proof("abc1234"));
  assert.deepEqual(map.documents, [{ id: "brief", chapters: 1, sections: 2 }]);
  assert.deepEqual(map.items[0].sources, ["Projects > Role in the product"]);
  assert.deepEqual(map.proof, { at: "2026-12-20T00:00:00Z", services: true });
  const [requirement] = map.items[0].requirements;
  assert.equal(requirement.status, "proven");
  assert.deepEqual(
    requirement.proofs.map(({ layer, result }) => [layer, result]),
    [
      ["server", "passed"],
      ["web", null],
    ],
  );
  const stale = mapOf(snap, proof("0000000"));
  assert.equal(stale.proof, null);
  assert.equal(stale.items[0].requirements[0].status, null);
});

test("a source is written until the script passes it, then checked until the checker finds no gap", () => {
  const job = { round: 1, busy: null };
  const file = { ledger: "x", problems: [], check: null, print: "h1" };
  assert.deepEqual(stepOf({ ...file, ledger: null }, job), { step: "write" });
  assert.deepEqual(stepOf({ ...file, problems: ["¶3 missing"] }, job), {
    step: "write",
    why: ["¶3 missing"],
  });
  assert.deepEqual(stepOf(file, job), { step: "check" });
  // A check of what was written before does not count.
  assert.deepEqual(stepOf({ ...file, check: "CHECK: FAITHFUL\nFILE: h0\n" }, job), {
    step: "check",
  });
  assert.deepEqual(stepOf({ ...file, check: "CHECK: GAPS\nFILE: h1\n" }, job), {
    step: "write",
    gaps: true,
  });
  assert.deepEqual(stepOf({ ...file, check: "CHECK: FAITHFUL\nFILE: h1\n" }, job), {
    step: "ready",
  });
  assert.deepEqual(stepOf(file, { ...job, busy: "write" }), { step: "busy" });
  // A conflict waits for a person, whatever else is wrong.
  const conflict =
    "docs/desired/sources/x.md:9: a conflict waits for a decision: ¶4 contradicts PR-016";
  assert.deepEqual(stepOf({ ...file, problems: [conflict] }, job), {
    step: "conflict",
    why: [conflict],
  });
  assert.deepEqual(
    problemsFor("brief/projects", [
      "docs/desired/sources/brief-projects.md: no requirement cites brief/projects > Role ¶2",
      "docs/desired/sources/brief-tasks.md: no requirement cites brief/tasks > Role ¶2",
      'docs/desired/projects.md:4: PR-001 has no "From"',
    ]).length,
    2,
  );
});

test("what an item was asked is built when its spec cites it, and proven when that requirement is", () => {
  const files = {
    "docs/brief.md": "## Projects\n\n### Role\n\nOne owner.\n",
    "docs/desired/projects.md":
      "# Projects\n\nCode: PR\n\n### PR-001: One owner\n\nOne owner.\n\nFrom: brief/projects > Role ¶1\n\n### PR-002: Review\n\nReviewed.\n\nFrom: brief/projects > Role ¶1\nAmended by: #18: by the team lead.\n",
    "docs/desires/2027-01-15-export.md": "# Export\n\nThe export carries the logo.\n",
  };
  const items = [
    {
      id: "projects",
      requirements: [
        { name: "One owner per project", sources: ["PR-001", "#14"], status: "proven" },
      ],
    },
  ];
  const { byItem, sources } = askedOf(
    {
      read: (path) => files[path],
      desired: ["docs/desired/projects.md"],
      ledgers: ["docs/desired/sources/brief-projects.md"],
      desires: ["docs/desires/2027-01-15-export.md"],
    },
    items,
  );
  assert.deepEqual(byItem.projects, [
    {
      id: "PR-001",
      name: "One owner",
      amended: 0,
      withdrawn: false,
      built: [{ name: "One owner per project", status: "proven" }],
    },
    { id: "PR-002", name: "Review", amended: 1, withdrawn: false, built: [] },
  ]);
  assert.deepEqual(sources, [
    { id: "brief/projects", name: "Projects", paragraphs: 1, converted: true },
    { id: "desires/2027-01-15-export", name: "Export", paragraphs: 1, converted: false },
  ]);
});
